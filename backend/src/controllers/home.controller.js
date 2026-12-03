const mongoose = require('mongoose');
const User = require('../models/User');
const Book = require('../models/Book');
const TechItem = require('../models/TechItem');
const Ride = require('../models/Ride');
const Hostel = require('../models/Hostel');

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// GET /api/explore - Merged newest-first feed with cursor pagination
exports.getExploreFeed = async (req, res, next) => {
  try {
    const { cursor, module: selectedModule = 'all' } = req.query;
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);

    let cursorDate = null;
    let cursorId = null;

    if (cursor) {
      if (mongoose.Types.ObjectId.isValid(cursor)) {
        cursorId = new mongoose.Types.ObjectId(cursor);
        // Look up the document to get its exact createdAt, or derive from ObjectId timestamp
        const [ride, hostel, book, tech] = await Promise.all([
          Ride.findById(cursorId).select('createdAt'),
          Hostel.findById(cursorId).select('createdAt'),
          Book.findById(cursorId).select('createdAt'),
          TechItem.findById(cursorId).select('createdAt')
        ]);
        const found = ride || hostel || book || tech;
        cursorDate = found?.createdAt || cursorId.getTimestamp();
      } else {
        const parsed = new Date(cursor);
        if (!isNaN(parsed.getTime())) {
          cursorDate = parsed;
        }
      }
    }

    const cursorFilter = cursorDate
      ? cursorId
        ? {
            $or: [
              { createdAt: { $lt: cursorDate } },
              { createdAt: cursorDate, _id: { $lt: cursorId } }
            ]
          }
        : { createdAt: { $lt: cursorDate } }
      : {};

    const shouldInclude = (mod) => selectedModule === 'all' || selectedModule === mod;

    const queries = [];

    // Rides query
    if (shouldInclude('ride')) {
      const rideFilter = {
        status: { $in: ['active', 'open'] },
        isActive: { $ne: false },
        isDeleted: { $ne: true },
        ...cursorFilter
      };
      if (req.user && req.user._id) {
        rideFilter.driver = { $ne: req.user._id };
      }
      queries.push(
        Ride.find(rideFilter)
          .sort({ createdAt: -1, _id: -1 })
          .limit(limit + 1)
          .lean()
          .then(rides => rides.map(r => {
            const fromAddr = (typeof r.from === 'object' ? (r.from?.address || r.from?.name) : r.from) || 'Origin';
            const toAddr = (typeof r.to === 'object' ? (r.to?.address || r.to?.name) : r.to) || 'Destination';
            const seatText = `${r.seatsAvailable || r.seats || 1} seat${(r.seatsAvailable || r.seats) === 1 ? '' : 's'}`;
            return {
              type: 'ride',
              id: r._id,
              title: `${fromAddr} ➔ ${toAddr}`,
              subtitle: `${r.time || ''} · ${seatText} available`.trim().replace(/^·\s*/, ''),
              price: r.fare !== undefined && r.fare !== null ? Number(r.fare) : null,
              imageUrl: null,
              createdAt: r.createdAt
            };
          }))
      );
    } else {
      queries.push(Promise.resolve([]));
    }

    // Hostels query
    if (shouldInclude('hostel')) {
      const hostelFilter = {
        status: 'approved',
        isActive: true,
        isDeleted: false,
        ...cursorFilter
      };
      queries.push(
        Hostel.find(hostelFilter)
          .sort({ createdAt: -1, _id: -1 })
          .limit(limit + 1)
          .lean()
          .then(hostels => hostels.map(h => ({
            type: 'hostel',
            id: h._id,
            title: h.name,
            subtitle: `${h.distanceFromCUI || 1} km from campus · ${h.genderPolicy ? h.genderPolicy.charAt(0).toUpperCase() + h.genderPolicy.slice(1) : 'Mixed'}`,
            price: h.pricePerMonth !== undefined ? Number(h.pricePerMonth) : null,
            imageUrl: Array.isArray(h.photos) && h.photos.length > 0 ? h.photos[0] : null,
            createdAt: h.createdAt
          })))
      );
    } else {
      queries.push(Promise.resolve([]));
    }

    // Books query
    if (shouldInclude('book')) {
      const bookFilter = {
        status: 'available',
        isActive: true,
        isDeleted: false,
        ...cursorFilter
      };
      queries.push(
        Book.find(bookFilter)
          .sort({ createdAt: -1, _id: -1 })
          .limit(limit + 1)
          .lean()
          .then(books => books.map(b => {
            const author = b.author || '';
            const tag = b.courseCode || b.condition || '';
            const sub = [author, tag].filter(Boolean).join(' · ');
            return {
              type: 'book',
              id: b._id,
              title: b.title,
              subtitle: sub || 'Textbook',
              price: b.exchangeOnly ? 'Exchange' : (b.price !== undefined ? Number(b.price) : null),
              imageUrl: b.coverPhoto || null,
              createdAt: b.createdAt
            };
          }))
      );
    } else {
      queries.push(Promise.resolve([]));
    }

    // Tech query
    if (shouldInclude('tech')) {
      const techFilter = {
        status: 'available',
        isActive: true,
        isDeleted: false,
        ...cursorFilter
      };
      queries.push(
        TechItem.find(techFilter)
          .sort({ createdAt: -1, _id: -1 })
          .limit(limit + 1)
          .lean()
          .then(tech => tech.map(t => ({
            type: 'tech',
            id: t._id,
            title: t.name,
            subtitle: `${t.category} · ${t.condition}`,
            price: t.price !== undefined ? Number(t.price) : null,
            imageUrl: Array.isArray(t.photos) && t.photos.length > 0 ? t.photos[0] : null,
            createdAt: t.createdAt
          })))
      );
    } else {
      queries.push(Promise.resolve([]));
    }

    const [rideItems, hostelItems, bookItems, techItems] = await Promise.all(queries);

    const merged = [...rideItems, ...hostelItems, ...bookItems, ...techItems]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const pageItems = merged.slice(0, limit);
    const hasMore = merged.length > limit;
    const nextCursor = pageItems.length > 0 ? pageItems[pageItems.length - 1].id : null;

    res.status(200).json({
      items: pageItems,
      nextCursor: hasMore ? nextCursor : null,
      hasMore
    });
  } catch (error) {
    next(error);
  }
};

exports.getRecentListings = async (req, res, next) => {
  try {
    const [books, tech, rides, hostels] = await Promise.all([
      Book.find({ status: 'available' })
        .populate('seller', 'name avatarUrl')
        .sort({ createdAt: -1 })
        .limit(4)
        .lean(),
      TechItem.find({ status: 'available' })
        .populate('seller', 'name avatarUrl')
        .sort({ createdAt: -1 })
        .limit(4)
        .lean(),
      Ride.find({ status: { $in: ['active', 'open'] }, isActive: { $ne: false }, isDeleted: { $ne: true } })
        .populate('driver', 'name avatarUrl')
        .sort({ createdAt: -1 })
        .limit(4)
        .lean(),
      Hostel.find({ status: 'approved', isActive: { $ne: false }, isDeleted: { $ne: true } })
        .populate('owner', 'name avatarUrl')
        .sort({ createdAt: -1 })
        .limit(4)
        .lean()
    ]);

    const listings = [
      ...books.map(b => ({
        ...b,
        type: 'book',
        tag: 'Book',
        imageUrl: b.coverPhoto || null
      })),
      ...tech.map(t => ({
        ...t,
        type: 'tech',
        tag: 'Tech',
        title: t.name,
        imageUrl: Array.isArray(t.photos) && t.photos.length > 0 ? t.photos[0] : null
      })),
      ...rides.map(r => {
        const fromAddr = (typeof r.from === 'object' ? (r.from?.address || r.from?.name) : r.from) || 'Campus';
        const toAddr = (typeof r.to === 'object' ? (r.to?.address || r.to?.name) : r.to) || 'Destination';
        return {
          ...r,
          type: 'ride',
          tag: 'Ride',
          title: `${fromAddr} ➔ ${toAddr}`,
          subtitle: `${r.time || ''} · ${r.seatsAvailable || r.seats || 1} seats available`,
          location: `${fromAddr} to ${toAddr}`,
          price: r.fare,
          imageUrl: null
        };
      }),
      ...hostels.map(h => ({
        ...h,
        type: 'hostel',
        tag: 'Hostel',
        title: h.name,
        subtitle: `${h.distanceFromCUI || 1} km from campus · ${h.genderPolicy ? h.genderPolicy.charAt(0).toUpperCase() + h.genderPolicy.slice(1) : 'Mixed'}`,
        location: h.address || 'Near CUI Attock',
        price: h.pricePerMonth,
        imageUrl: Array.isArray(h.photos) && h.photos.length > 0 ? h.photos[0] : null
      }))
    ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    res.status(200).json({ listings });
  } catch (error) {
    next(error);
  }
};

exports.searchAll = async (req, res, next) => {
  try {
    const { q } = req.query;
    if (!q || typeof q !== 'string' || !q.trim()) {
      return res.status(200).json({ rides: [], hostels: [], books: [], tech: [] });
    }

    const regex = new RegExp(escapeRegex(q.trim()), 'i');

    const [rides, hostels, books, tech] = await Promise.all([
      Ride.find({
        status: { $in: ['active', 'open'] },
        isActive: { $ne: false },
        isDeleted: { $ne: true },
        $or: [
          { 'from.name': regex },
          { 'from.address': regex },
          { 'to.name': regex },
          { 'to.address': regex }
        ]
      }).populate('driver', 'name avatarUrl').limit(2).lean(),
      Hostel.find({
        status: 'approved',
        isActive: true,
        isDeleted: false,
        $or: [{ name: regex }, { address: regex }]
      }).populate('owner', 'name avatarUrl').limit(2).lean(),
      Book.find({
        status: 'available',
        isActive: true,
        isDeleted: false,
        $or: [{ title: regex }, { author: regex }]
      }).populate('seller', 'name avatarUrl').limit(2).lean(),
      TechItem.find({
        status: 'available',
        isActive: true,
        isDeleted: false,
        $or: [{ name: regex }, { description: regex }]
      }).populate('seller', 'name avatarUrl').limit(2).lean()
    ]);

    res.status(200).json({ rides, hostels, books, tech });
  } catch (error) {
    next(error);
  }
};
