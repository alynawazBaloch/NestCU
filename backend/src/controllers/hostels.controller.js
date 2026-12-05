const Hostel = require('../models/Hostel');
const HostelReview = require('../models/HostelReview');
const User = require('../models/User');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const { emitToRoom } = require('../services/socket.service');
const { createAppNotification } = require('../services/push.service');
const { uploadImageBuffer } = require('../services/cloudinary.service');

// CUI Wah Campus Reference Coordinates
const CUI_COORDS = { lat: 33.7660, lng: 72.3600 };

// Haversine distance calculator in KM
const calculateDistanceFromCUI = (lat, lng) => {
  if (!lat || !lng) return null;
  const R = 6371; // Earth radius in km
  const dLat = (lat - CUI_COORDS.lat) * (Math.PI / 180);
  const dLon = (lng - CUI_COORDS.lng) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(CUI_COORDS.lat * (Math.PI / 180)) *
      Math.cos(lat * (Math.PI / 180)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return parseFloat((R * c).toFixed(1));
};

// GET /api/hostels - returns approved active listings immediately
exports.getHostels = async (req, res, next) => {
  try {
    const { genderPolicy, priceMin, priceMax, amenities, search } = req.query;

    const andClauses = [{ isDeleted: { $ne: true } }, { status: 'approved' }];

    if (genderPolicy && genderPolicy.toLowerCase() !== 'all') {
      andClauses.push({ genderPolicy: genderPolicy.toLowerCase() });
    }

    if (priceMin || priceMax) {
      const priceRange = {};
      if (priceMin) priceRange.$gte = parseInt(priceMin, 10);
      if (priceMax) priceRange.$lte = parseInt(priceMax, 10);
      andClauses.push({ pricePerMonth: priceRange });
    }

    if (amenities) {
      const list = amenities.split(',').map(a => a.trim()).filter(Boolean);
      if (list.length > 0) {
        andClauses.push({ amenities: { $all: list } });
      }
    }

    if (search && search.trim()) {
      const searchRegex = new RegExp(search.trim(), 'i');
      andClauses.push({
        $or: [
          { name: searchRegex },
          { address: searchRegex },
          { description: searchRegex }
        ]
      });
    }

    const filter = andClauses.length === 1 ? andClauses[0] : { $and: andClauses };

    const hostels = await Hostel.find(filter)
      .populate('owner', 'name email avatarUrl phone communityRating')
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({ hostels });
  } catch (error) {
    next(error);
  }
};

const safeJsonParse = (val, fallback = null) => {
  if (typeof val !== 'string') return val ?? fallback;
  const trimmed = val.trim();
  if (!trimmed) return fallback;
  try {
    return JSON.parse(trimmed);
  } catch {
    return fallback;
  }
};

const parseAmenitiesField = (raw) => {
  if (Array.isArray(raw)) return raw.map(a => String(a).trim()).filter(Boolean);
  if (typeof raw !== 'string') return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[')) {
    const parsed = safeJsonParse(trimmed, []);
    if (Array.isArray(parsed)) {
      return parsed.map(a => String(a).trim()).filter(Boolean);
    }
  }
  return trimmed.split(',').map(a => a.trim()).filter(Boolean);
};

const parsePhotosField = (photos, existingPhotos) => {
  const collect = (input) => {
    if (!input) return [];
    if (Array.isArray(input)) return input;
    if (typeof input === 'string') {
      const trimmed = input.trim();
      if (!trimmed) return [];
      if (trimmed.startsWith('[')) {
        const parsed = safeJsonParse(trimmed, []);
        return Array.isArray(parsed) ? parsed : [];
      }
      return [trimmed];
    }
    return [];
  };
  return [...collect(existingPhotos), ...collect(photos)]
    .map(u => (typeof u === 'string' ? u.trim() : ''))
    .filter(u => /^https?:\/\//i.test(u));
};

// POST /api/hostels - create a new listing
exports.createHostel = async (req, res, next) => {
  try {
    const { 
      name, 
      title,
      address, 
      distanceFromCUI, 
      pricePerMonth, 
      genderPolicy, 
      amenities, 
      description, 
      contactNumber, 
      coordinates, 
      photos,
      existingPhotos,
      isCameraUploaded
    } = req.body;

    const resolvedName = (name || title || '').trim();
    if (!resolvedName || !address || !String(address).trim() || pricePerMonth === undefined || pricePerMonth === '' || !genderPolicy || !description || !String(description).trim()) {
      return res.status(400).json({ error: 'Missing required fields: name, address, pricePerMonth, genderPolicy, and description are required.' });
    }

    const parsedPrice = parseFloat(pricePerMonth);
    if (isNaN(parsedPrice) || parsedPrice < 0) {
      return res.status(400).json({ error: 'Price must be a positive number' });
    }

    const normGenderPolicy = String(genderPolicy).trim().toLowerCase();
    if (!['male', 'female', 'mixed'].includes(normGenderPolicy)) {
      return res.status(400).json({ error: 'Gender policy must be male, female, or mixed' });
    }

    const parsedCoords = safeJsonParse(coordinates, null);
    let computedDistance = distanceFromCUI !== undefined && distanceFromCUI !== '' ? parseFloat(distanceFromCUI) : null;

    if (parsedCoords && parsedCoords.lat && parsedCoords.lng && (computedDistance === null || isNaN(computedDistance))) {
      computedDistance = calculateDistanceFromCUI(Number(parsedCoords.lat), Number(parsedCoords.lng));
    }

    if (computedDistance === null || isNaN(computedDistance) || computedDistance < 0) {
      computedDistance = 1.0; // fallback default if distance & coords missing
    }

    const photoList = parsePhotosField(photos, existingPhotos);

    const filesToUpload = req.files && req.files.length > 0 ? req.files : (req.file ? [req.file] : []);
    if (filesToUpload.length > 0) {
      try {
        const uploadedUrls = await Promise.all(
          filesToUpload.map(f => uploadImageBuffer(f.buffer, { folder: 'nestcu/hostels' }))
        );
        photoList.push(...uploadedUrls);
      } catch (uploadErr) {
        console.error('Hostel photos upload error:', uploadErr);
        return res.status(502).json({ error: 'Photo upload failed, please try again' });
      }
    }

    const hostel = new Hostel({
      owner: req.user._id,
      name: resolvedName,
      address: String(address).trim(),
      distanceFromCUI: computedDistance,
      pricePerMonth: parsedPrice,
      genderPolicy: normGenderPolicy,
      amenities: parseAmenitiesField(amenities),
      photos: photoList,
      description: String(description).trim(),
      contactNumber: contactNumber ? String(contactNumber).trim() : '',
      coordinates: parsedCoords && parsedCoords.lat && parsedCoords.lng
        ? { lat: Number(parsedCoords.lat), lng: Number(parsedCoords.lng) }
        : { lat: 33.7830, lng: 72.3526 },
      isCameraUploaded: isCameraUploaded === true || isCameraUploaded === 'true',
      status: 'approved',
      isActive: true,
      isDeleted: false
    });

    await hostel.save();

    // Increment user's hostel listing count
    await User.findByIdAndUpdate(req.user._id, { $inc: { 'listingsCount.hostels': 1 } });

    res.status(201).json({ message: 'Hostel listing published successfully!', hostel });
  } catch (error) {
    next(error);
  }
};

// GET /api/hostels/:id - get hostel details + reviews + price comparison
exports.getHostelById = async (req, res, next) => {
  try {
    const hostel = await Hostel.findById(req.params.id)
      .populate('owner', 'name email avatarUrl phone communityRating')
      .lean();
      
    if (!hostel) {
      return res.status(404).json({ error: 'Hostel not found.' });
    }

    const reviews = await HostelReview.find({ hostel: hostel._id })
      .populate('reviewer', 'name email avatarUrl department yearOfStudy')
      .sort({ createdAt: -1 })
      .lean();

    // Check if current user saved this hostel
    const currentUser = await User.findById(req.user._id).select('savedHostels').lean();
    const isSaved = currentUser?.savedHostels?.some(id => id.toString() === hostel._id.toString()) || false;

    // Price Trend & Comparison: Compute average price for approved hostels with same gender policy
    const policyHostels = await Hostel.find({
      status: 'approved',
      genderPolicy: hostel.genderPolicy,
      _id: { $ne: hostel._id }
    }).select('pricePerMonth').lean();

    let priceComparison = null;
    if (policyHostels.length > 0) {
      const sum = policyHostels.reduce((acc, h) => acc + h.pricePerMonth, 0);
      const avgRent = Math.round(sum / policyHostels.length);
      const diffAmount = hostel.pricePerMonth - avgRent;
      const diffPercent = Math.round((Math.abs(diffAmount) / avgRent) * 100);
      priceComparison = {
        averageRent: avgRent,
        diffAmount,
        diffPercent,
        isBelowAverage: diffAmount <= 0,
        sampleCount: policyHostels.length
      };
    } else {
      priceComparison = {
        averageRent: hostel.pricePerMonth,
        diffAmount: 0,
        diffPercent: 0,
        isBelowAverage: true,
        sampleCount: 1
      };
    }

    // Roommate matching count for this hostel's gender policy
    const roommateSeekersCount = await User.countDocuments({
      'roommateProfile.isLooking': true,
      _id: { $ne: req.user._id }
    });

    res.status(200).json({ 
      hostel, 
      reviews, 
      isSaved,
      priceComparison,
      roommateSeekersCount
    });
  } catch (error) {
    next(error);
  }
};

// PUT /api/hostels/:id - update listing with core vs non-core edit rule
exports.updateHostel = async (req, res, next) => {
  try {
    const hostel = await Hostel.findById(req.params.id);
    if (!hostel) {
      return res.status(404).json({ error: 'Hostel not found.' });
    }

    if (hostel.owner.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'You are not authorized to edit this listing.' });
    }

    const { 
      name, 
      title,
      address, 
      pricePerMonth, 
      genderPolicy, 
      amenities, 
      distanceFromCUI, 
      coordinates, 
      description, 
      contactNumber, 
      photos,
      existingPhotos,
      isCameraUploaded 
    } = req.body;

    if (pricePerMonth !== undefined && pricePerMonth !== '' && parseFloat(pricePerMonth) < 0) {
      return res.status(400).json({ error: 'Price cannot be negative' });
    }

    const resolvedUpdateName = name || title;
    if (resolvedUpdateName) hostel.name = String(resolvedUpdateName).trim();
    if (address) hostel.address = String(address).trim();
    if (pricePerMonth !== undefined && pricePerMonth !== '') hostel.pricePerMonth = parseFloat(pricePerMonth);
    if (genderPolicy) hostel.genderPolicy = String(genderPolicy).trim().toLowerCase();
    if (amenities !== undefined) hostel.amenities = parseAmenitiesField(amenities);
    if (description !== undefined) hostel.description = String(description).trim();
    if (contactNumber !== undefined) hostel.contactNumber = String(contactNumber).trim();

    const filesToUpload = req.files && req.files.length > 0 ? req.files : (req.file ? [req.file] : []);
    if (photos !== undefined || existingPhotos !== undefined || filesToUpload.length > 0) {
      const updatedPhotos = parsePhotosField(photos, existingPhotos);
      if (filesToUpload.length > 0) {
        try {
          const uploadedUrls = await Promise.all(
            filesToUpload.map(f => uploadImageBuffer(f.buffer, { folder: 'nestcu/hostels' }))
          );
          updatedPhotos.push(...uploadedUrls);
        } catch (uploadErr) {
          console.error('Hostel update photos upload error:', uploadErr);
          return res.status(502).json({ error: 'Photo upload failed, please try again' });
        }
      }
      hostel.photos = updatedPhotos;
    }

    if (isCameraUploaded !== undefined) {
      hostel.isCameraUploaded = isCameraUploaded === true || isCameraUploaded === 'true';
    }

    if (coordinates) {
      const parsedCoords = safeJsonParse(coordinates, null);
      if (parsedCoords && parsedCoords.lat && parsedCoords.lng) {
        hostel.coordinates = { lat: Number(parsedCoords.lat), lng: Number(parsedCoords.lng) };
        if (distanceFromCUI === undefined || distanceFromCUI === '') {
          hostel.distanceFromCUI = calculateDistanceFromCUI(Number(parsedCoords.lat), Number(parsedCoords.lng)) || hostel.distanceFromCUI;
        }
      }
    }
    if (distanceFromCUI !== undefined && distanceFromCUI !== '') {
      const parsedDist = parseFloat(distanceFromCUI);
      if (!isNaN(parsedDist)) hostel.distanceFromCUI = parsedDist;
    }

    // Publish updated listings immediately without holding them in pending moderation
    if (hostel.status === 'pending' || hostel.status === 're_review' || hostel.status === 'rejected' || hostel.status === 'changes_requested') {
      hostel.status = 'approved';
      hostel.rejectionReason = null;
      hostel.changesRequestedNotes = null;
    }

    await hostel.save();
    res.status(200).json({ 
      message: 'Listing updated successfully.', 
      hostel 
    });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/hostels/:id - soft delete
exports.deleteHostel = async (req, res, next) => {
  try {
    const hostel = await Hostel.findById(req.params.id);
    if (!hostel) {
      return res.status(404).json({ error: 'Hostel not found.' });
    }

    if (hostel.owner.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'You are not authorized to delete this listing.' });
    }

    hostel.isActive = false;
    hostel.isDeleted = true;
    await hostel.save();

    await User.findByIdAndUpdate(hostel.owner, { $inc: { 'listingsCount.hostels': -1 } });

    res.status(200).json({ message: 'Hostel listing deleted successfully.' });
  } catch (error) {
    next(error);
  }
};

// POST /api/hostels/:id/review - create or update user's single review + recalculate distributions
exports.createHostelReview = async (req, res, next) => {
  try {
    const { rating, comment } = req.body;
    const hostelId = req.params.id;

    if (!rating || rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'Rating must be between 1 and 5 stars' });
    }

    const hostel = await Hostel.findById(hostelId);
    if (!hostel) {
      return res.status(404).json({ error: 'Hostel not found.' });
    }

    // Single review constraint per user per hostel
    let review = await HostelReview.findOne({ hostel: hostelId, reviewer: req.user._id });
    if (review) {
      review.rating = rating;
      review.comment = comment ? comment.trim() : '';
      await review.save();
    } else {
      review = new HostelReview({
        hostel: hostelId,
        reviewer: req.user._id,
        rating,
        comment: comment ? comment.trim() : ''
      });
      await review.save();
    }

    // Recalculate hostel average rating & breakdown
    const allReviews = await HostelReview.find({ hostel: hostelId });
    const count = allReviews.length;
    const breakdown = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let sum = 0;

    allReviews.forEach(r => {
      sum += r.rating;
      if (breakdown[r.rating] !== undefined) {
        breakdown[r.rating] += 1;
      }
    });

    hostel.reviewsCount = count;
    hostel.averageRating = count > 0 ? parseFloat((sum / count).toFixed(1)) : 0;
    hostel.ratingBreakdown = breakdown;
    await hostel.save();

    const populatedReview = await HostelReview.findById(review._id)
      .populate('reviewer', 'name email avatarUrl department yearOfStudy');

    res.status(201).json({ 
      message: 'Review recorded successfully!', 
      review: populatedReview,
      averageRating: hostel.averageRating,
      reviewsCount: hostel.reviewsCount,
      ratingBreakdown: hostel.ratingBreakdown
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/hostels/:id/visit-request - schedule a visit & message owner
exports.requestHostelVisit = async (req, res, next) => {
  try {
    const { preferredDate, preferredTime, note } = req.body;
    const hostelId = req.params.id;

    const hostel = await Hostel.findById(hostelId).populate('owner');
    if (!hostel) {
      return res.status(404).json({ error: 'Hostel not found.' });
    }

    if (hostel.owner._id.toString() === req.user._id.toString()) {
      return res.status(400).json({ error: 'You cannot request a visit to your own hostel.' });
    }

    // Increment denormalized count
    hostel.visitRequestsCount = (hostel.visitRequestsCount || 0) + 1;
    await hostel.save();

    // Create or retrieve idempotent conversation with owner
    let conversation = await Conversation.findOne({
      participants: { $all: [req.user._id, hostel.owner._id], $size: 2 },
      'context.module': 'hostel',
      'context.refId': hostel._id
    });

    if (!conversation) {
      conversation = new Conversation({
        participants: [req.user._id, hostel.owner._id],
        context: {
          module: 'hostel',
          refId: hostel._id
        },
        contextType: 'hostel',
        contextTitle: hostel.name || 'Hostel Inquiry',
        requestStatus: 'active',
        requestedBy: null,
        unreadCounts: {
          [req.user._id.toString()]: 0,
          [hostel.owner._id.toString()]: 0
        }
      });
      await conversation.save();
    } else if (conversation.requestStatus !== 'active') {
      conversation.requestStatus = 'active';
      conversation.requestedBy = null;
      conversation.contextType = 'hostel';
      conversation.contextTitle = hostel.name || conversation.contextTitle;
    }

    const messageText = `📅 VISIT REQUEST FOR ${hostel.name.toUpperCase()}\nPreferred Date: ${preferredDate || 'Flexible'}\nTime: ${preferredTime || 'Anytime'}${note ? `\nNote: ${note}` : ''}`;

    const message = new Message({
      conversation: conversation._id,
      sender: req.user._id,
      text: messageText,
      readBy: [req.user._id]
    });
    await message.save();

    // Update conversation preview
    conversation.lastMessage = {
      text: `📅 Visit Request: ${preferredDate || 'Upcoming'}`,
      sender: req.user._id,
      createdAt: message.createdAt
    };
    const currentUnread = conversation.unreadCounts.get(hostel.owner._id.toString()) || 0;
    conversation.unreadCounts.set(hostel.owner._id.toString(), currentUnread + 1);
    await conversation.save();

    const populatedMessage = await Message.findById(message._id)
      .populate('sender', 'name email avatarUrl department yearOfStudy');

    emitToRoom(`conversation:${conversation._id}`, 'message:new', populatedMessage);

    // In-app notification & push notification to owner
    await createAppNotification({
      userId: hostel.owner._id,
      type: 'visit_request',
      module: 'hostels',
      title: '🏠 New Hostel Visit Request!',
      body: `${req.user.name || 'A student'} requested to view ${hostel.name} on ${preferredDate || 'soon'}.`,
      refId: hostel._id,
      actor: req.user._id,
      data: { conversationId: conversation._id, hostelId: hostel._id, type: 'visit_request' },
      preferenceKey: 'newMessages'
    });

    res.status(200).json({ 
      message: 'Visit request submitted to owner!', 
      conversationId: conversation._id,
      visitRequestsCount: hostel.visitRequestsCount
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/hostels/:id/save - toggle saved hostel (wishlist)
exports.toggleSaveHostel = async (req, res, next) => {
  try {
    const hostelId = req.params.id;
    const user = await User.findById(req.user._id);

    const isAlreadySaved = user.savedHostels?.some(id => id.toString() === hostelId);

    if (isAlreadySaved) {
      user.savedHostels = user.savedHostels.filter(id => id.toString() !== hostelId);
    } else {
      user.savedHostels.push(hostelId);
    }

    await user.save();
    res.status(200).json({ 
      isSaved: !isAlreadySaved, 
      message: !isAlreadySaved ? 'Hostel added to saved list' : 'Hostel removed from saved list' 
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/hostels/saved - get all saved hostels for current user
exports.getSavedHostels = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).populate({
      path: 'savedHostels',
      populate: { path: 'owner', select: 'name email avatarUrl phone' }
    });

    const savedList = (user.savedHostels || []).map(h => {
      if (!h || h.isDeleted || !h.isActive) {
        return {
          _id: h?._id || 'unavailable',
          name: h?.name || 'Deactivated Hostel',
          address: h?.address || 'Location unavailable',
          pricePerMonth: h?.pricePerMonth || 0,
          isAvailable: false
        };
      }
      return {
        ...h.toObject(),
        isAvailable: h.status === 'approved'
      };
    });

    res.status(200).json({ savedHostels: savedList });
  } catch (error) {
    next(error);
  }
};

// GET /api/hostels/:id/roommates - find students seeking roommates
exports.getRoommateMatches = async (req, res, next) => {
  try {
    const hostelId = req.params.id;
    const hostel = await Hostel.findById(hostelId);

    const query = {
      'roommateProfile.isLooking': true,
      _id: { $ne: req.user._id }
    };

    if (hostel && hostel.genderPolicy && ['male', 'female'].includes(hostel.genderPolicy)) {
      query.gender = hostel.genderPolicy;
    }

    const roommates = await User.find(query)
      .select('name email avatarUrl department yearOfStudy gender roommateProfile')
      .limit(10);

    res.status(200).json({ roommates, totalFound: roommates.length });
  } catch (error) {
    next(error);
  }
};

// PUT /api/hostels/profile/roommate-profile - update roommate preferences
exports.updateRoommateProfile = async (req, res, next) => {
  try {
    const { isLooking, cleanliness, sleepSchedule, lifestyle, note } = req.body;
    const user = await User.findById(req.user._id);

    if (isLooking !== undefined) user.roommateProfile.isLooking = Boolean(isLooking);
    if (cleanliness) user.roommateProfile.cleanliness = cleanliness;
    if (sleepSchedule) user.roommateProfile.sleepSchedule = sleepSchedule;
    if (lifestyle) user.roommateProfile.lifestyle = lifestyle;
    if (note !== undefined) user.roommateProfile.note = note.slice(0, 200);

    await user.save();
    res.status(200).json({ 
      message: 'Roommate preferences updated successfully!', 
      roommateProfile: user.roommateProfile 
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/hostels/my/listings - get current user's listings
exports.getMyHostels = async (req, res, next) => {
  try {
    const hostels = await Hostel.find({ owner: req.user._id, isDeleted: false })
      .sort({ createdAt: -1 })
      .lean();
    res.status(200).json({ hostels });
  } catch (error) {
    next(error);
  }
};
