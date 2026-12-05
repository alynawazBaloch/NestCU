const Book = require('../models/Book');
const User = require('../models/User');
const SavedSearch = require('../models/SavedSearch');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const Notification = require('../models/Notification');
const { createAppNotification } = require('../services/push.service');
const { uploadImageBuffer } = require('../services/cloudinary.service');

function validateISBN(isbn) {
  if (!isbn || typeof isbn !== 'string') return true;
  const clean = isbn.replace(/[-\s]/g, '').toUpperCase();
  if (clean.length === 10) {
    let sum = 0;
    for (let i = 0; i < 9; i++) {
      if (clean[i] < '0' || clean[i] > '9') return false;
      sum += (10 - i) * parseInt(clean[i], 10);
    }
    const check = clean[9] === 'X' ? 10 : parseInt(clean[9], 10);
    if (isNaN(check)) return false;
    sum += check;
    return sum % 11 === 0;
  } else if (clean.length === 13) {
    let sum = 0;
    for (let i = 0; i < 13; i++) {
      if (clean[i] < '0' || clean[i] > '9') return false;
      const weight = i % 2 === 0 ? 1 : 3;
      sum += weight * parseInt(clean[i], 10);
    }
    return sum % 10 === 0;
  }
  return false;
}

exports.getBooks = async (req, res, next) => {
  try {
    const { semester, condition, priceMin, priceMax, exchangeOnly, isBundle, courseCode, q, status, seller } = req.query;
    const filter = { status: status || 'available' };

    if (seller) filter.seller = seller;
    if (semester) filter.semester = semester;
    if (condition) filter.condition = condition;

    if (courseCode) {
      filter.courseCode = Book.normalizeCourseCode(courseCode);
    }

    if (isBundle === 'true' || isBundle === true) {
      filter.isBundle = true;
    }

    if (priceMin || priceMax) {
      filter.price = {};
      if (priceMin) filter.price.$gte = parseInt(priceMin, 10);
      if (priceMax) filter.price.$lte = parseInt(priceMax, 10);
    }

    if (exchangeOnly === 'true' || exchangeOnly === true) {
      filter.exchangeOnly = true;
    }

    if (q) {
      const regex = new RegExp(q, 'i');
      filter.$or = [
        { title: regex },
        { author: regex },
        { courseCode: regex }
      ];
    }

    const books = await Book.find(filter)
      .populate('seller', 'name email avatarUrl phone communityRating createdAt')
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({ books });
  } catch (error) {
    next(error);
  }
};

exports.createBook = async (req, res, next) => {
  try {
    const { 
      title, 
      author, 
      isbn, 
      courseCode, 
      semester, 
      condition, 
      price, 
      exchangeOnly, 
      isBundle, 
      bundleItems, 
      coverPhoto, 
      description 
    } = req.body;

    if (!title || !author || !condition) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    if (isbn && !validateISBN(isbn)) {
      return res.status(400).json({ error: 'Invalid ISBN-10 or ISBN-13 checksum format' });
    }

    const isExchange = exchangeOnly === 'true' || exchangeOnly === true;
    const isBundleListing = isBundle === 'true' || isBundle === true;

    if (!isExchange && price !== undefined && price !== null && Number(price) < 0) {
      return res.status(400).json({ error: 'Price cannot be negative' });
    }

    let photo = typeof coverPhoto === 'string' && coverPhoto.trim() ? coverPhoto.trim() : undefined;
    const filesToUpload = Array.isArray(req.files)
      ? req.files
      : [
          ...(req.files?.photos || []),
          ...(req.files?.cover || []),
          ...(req.files?.coverPhoto || []),
          ...(req.file ? [req.file] : []),
        ];
    if (filesToUpload.length > 0) {
      try {
        const uploadedUrls = await Promise.all(
          filesToUpload.map(f => uploadImageBuffer(f.buffer, { folder: 'nestcu/books' }))
        );
        photo = uploadedUrls[0];
      } catch (uploadErr) {
        console.error('Book photo upload error:', uploadErr);
        return res.status(502).json({ error: 'Photo upload failed, please try again' });
      }
    }

    let parsedBundleItems = [];
    if (isBundleListing && bundleItems) {
      if (Array.isArray(bundleItems)) {
        parsedBundleItems = bundleItems;
      } else if (typeof bundleItems === 'string') {
        try {
          const parsed = JSON.parse(bundleItems);
          if (Array.isArray(parsed)) parsedBundleItems = parsed;
        } catch {
          parsedBundleItems = [];
        }
      }
    }

    const normalizedCourse = courseCode ? Book.normalizeCourseCode(courseCode) : undefined;

    const book = new Book({
      seller: req.user._id,
      title,
      author,
      isbn,
      courseCode: normalizedCourse,
      semester,
      condition,
      price: isExchange ? null : (price !== undefined && price !== null && price !== '' ? Number(price) : null),
      exchangeOnly: isExchange,
      isBundle: isBundleListing,
      bundleItems: parsedBundleItems,
      coverPhoto: photo,
      description,
      status: 'available',
      isActive: true,
      isDeleted: false
    });

    await book.save();

    // Increment user listings count
    await User.findByIdAndUpdate(req.user._id, {
      $inc: { 'listingsCount.books': 1 }
    });

    // Check matching saved searches & notify subscribers
    try {
      const activeSearches = await SavedSearch.find({
        module: 'book',
        isActive: true,
        user: { $ne: req.user._id }
      });

      for (const saved of activeSearches) {
        let isMatch = true;

        if (saved.courseCode && saved.courseCode !== normalizedCourse) {
          isMatch = false;
        }
        if (saved.semester && saved.semester !== semester) {
          isMatch = false;
        }
        if (saved.condition && saved.condition !== condition) {
          isMatch = false;
        }
        if (saved.maxPrice && book.price !== null && book.price > saved.maxPrice) {
          isMatch = false;
        }
        if (saved.q) {
          const qRegex = new RegExp(saved.q, 'i');
          if (!qRegex.test(title) && !qRegex.test(author)) {
            isMatch = false;
          }
        }

        if (isMatch) {
          await createAppNotification({
            userId: saved.user,
            type: 'saved_search_alert',
            module: 'books',
            title: '🔔 Book Alert Match!',
            body: `A new listing matching your saved search was posted: "${title}" for ${isExchange ? 'Exchange' : 'PKR ' + book.price}`,
            refId: book._id,
            data: { bookId: book._id, type: 'saved_search_alert' },
            preferenceKey: 'bookInquiries'
          });
        }
      }
    } catch (searchErr) {
      console.error('Error notifying saved search users:', searchErr);
    }

    res.status(201).json({ message: 'Book listed successfully', book });
  } catch (error) {
    next(error);
  }
};

exports.getBookById = async (req, res, next) => {
  try {
    const book = await Book.findById(req.params.id)
      .populate('seller', 'name email avatarUrl phone communityRating createdAt');
    
    if (!book) {
      return res.status(404).json({ error: 'Book not found' });
    }

    // Aggregate seller details
    const sellerBookCount = await Book.countDocuments({
      seller: book.seller?._id,
      isActive: true,
      isDeleted: false
    });

    let fairPriceStats = null;
    if (book.courseCode) {
      const stats = await Book.aggregate([
        { 
          $match: { 
            courseCode: book.courseCode, 
            price: { $ne: null, $gt: 0 }, 
            exchangeOnly: false,
            isActive: true, 
            isDeleted: false 
          } 
        },
        {
          $group: {
            _id: '$courseCode',
            avgPrice: { $avg: '$price' },
            minPrice: { $min: '$price' },
            maxPrice: { $max: '$price' },
            sampleCount: { $sum: 1 }
          }
        }
      ]);

      if (stats.length > 0) {
        fairPriceStats = {
          avgPrice: Math.round(stats[0].avgPrice),
          minPrice: stats[0].minPrice,
          maxPrice: stats[0].maxPrice,
          sampleCount: stats[0].sampleCount
        };
      }
    }

    res.status(200).json({ 
      book,
      sellerStats: {
        totalListings: sellerBookCount,
        memberSince: book.seller?.createdAt || null,
        communityRating: book.seller?.communityRating || 0
      },
      fairPriceStats
    });
  } catch (error) {
    next(error);
  }
};

exports.updateBook = async (req, res, next) => {
  try {
    const book = await Book.findById(req.params.id);
    if (!book) {
      return res.status(404).json({ error: 'Book not found' });
    }

    if (book.seller.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const { price, exchangeOnly, isbn, courseCode, isBundle, bundleItems } = req.body;

    if (isbn && !validateISBN(isbn)) {
      return res.status(400).json({ error: 'Invalid ISBN-10 or ISBN-13 checksum format' });
    }

    const isExchange = exchangeOnly !== undefined ? (exchangeOnly === 'true' || exchangeOnly === true) : book.exchangeOnly;

    if (!isExchange && price !== undefined && price !== null && Number(price) < 0) {
      return res.status(400).json({ error: 'Price cannot be negative' });
    }

    Object.assign(book, req.body);

    if (isExchange) {
      book.exchangeOnly = true;
      book.price = null;
    } else if (price !== undefined) {
      book.price = price !== null ? Number(price) : null;
      book.exchangeOnly = false;
    }

    if (courseCode) {
      book.courseCode = Book.normalizeCourseCode(courseCode);
    }

    if (isBundle !== undefined) {
      book.isBundle = isBundle === 'true' || isBundle === true;
      if (book.isBundle && Array.isArray(bundleItems)) {
        book.bundleItems = bundleItems;
      }
    }

    await book.save();

    res.status(200).json({ message: 'Book updated successfully', book });
  } catch (error) {
    next(error);
  }
};

exports.deleteBook = async (req, res, next) => {
  try {
    const book = await Book.findById(req.params.id);
    if (!book) {
      return res.status(404).json({ error: 'Book not found' });
    }

    if (book.seller.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    book.isActive = false;
    book.isDeleted = true;
    await book.save();

    res.status(200).json({ message: 'Book listing deleted' });
  } catch (error) {
    next(error);
  }
};

exports.updateBookStatus = async (req, res, next) => {
  try {
    const { status } = req.body;
    if (!['available', 'sold'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    const book = await Book.findById(req.params.id);
    if (!book) {
      return res.status(404).json({ error: 'Book not found' });
    }

    if (book.seller.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Only seller can update status' });
    }

    book.status = status;
    await book.save();

    res.status(200).json({ message: 'Book status updated', book });
  } catch (error) {
    next(error);
  }
};

// GET /api/books/fair-price - Fair-price indicator computed from listings
exports.getFairPrice = async (req, res, next) => {
  try {
    const { courseCode } = req.query;
    if (!courseCode) {
      return res.status(400).json({ error: 'Course code is required' });
    }

    const normalized = Book.normalizeCourseCode(courseCode);

    const stats = await Book.aggregate([
      { 
        $match: { 
          courseCode: normalized, 
          price: { $ne: null, $gt: 0 }, 
          exchangeOnly: false,
          isActive: true, 
          isDeleted: false 
        } 
      },
      {
        $group: {
          _id: '$courseCode',
          avgPrice: { $avg: '$price' },
          minPrice: { $min: '$price' },
          maxPrice: { $max: '$price' },
          sampleCount: { $sum: 1 },
          soldCount: {
            $sum: { $cond: [{ $eq: ['$status', 'sold'] }, 1, 0] }
          }
        }
      }
    ]);

    if (!stats || stats.length === 0) {
      return res.status(200).json({
        courseCode: normalized,
        hasData: false,
        message: `No recent sales or listings found for ${normalized}`
      });
    }

    const data = stats[0];
    res.status(200).json({
      courseCode: normalized,
      hasData: true,
      avgPrice: Math.round(data.avgPrice),
      minPrice: data.minPrice,
      maxPrice: data.maxPrice,
      sampleCount: data.sampleCount,
      soldCount: data.soldCount,
      hint: `Similar ${normalized} books recently sold for around PKR ${Math.round(data.avgPrice).toLocaleString()}`
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/books/:id/exchange-proposal - Send structured book trade proposal
exports.proposeExchange = async (req, res, next) => {
  try {
    const targetBookId = req.params.id;
    const { proposedBookId, note } = req.body;

    const targetBook = await Book.findById(targetBookId).populate('seller', 'name email avatarUrl phone');
    if (!targetBook) {
      return res.status(404).json({ error: 'Target book listing not found' });
    }

    if (targetBook.seller._id.toString() === req.user._id.toString()) {
      return res.status(400).json({ error: 'You cannot propose an exchange for your own listing' });
    }

    let proposedBook = null;
    if (proposedBookId) {
      proposedBook = await Book.findById(proposedBookId);
      if (!proposedBook || proposedBook.seller.toString() !== req.user._id.toString()) {
        return res.status(400).json({ error: 'Invalid proposed book: Must be listed by you' });
      }
    }

    // Find or create conversation with target book's seller
    let conversation = await Conversation.findOne({
      participants: { $all: [req.user._id, targetBook.seller._id] },
      'context.module': 'book',
      'context.refId': targetBook._id
    });

    if (!conversation) {
      conversation = new Conversation({
        participants: [req.user._id, targetBook.seller._id],
        context: {
          module: 'book',
          refId: targetBook._id
        },
        contextType: 'book',
        contextTitle: targetBook.title || 'Book Exchange',
        requestStatus: 'active',
        requestedBy: null,
      });
      await conversation.save();
    } else if (conversation.requestStatus !== 'active') {
      conversation.requestStatus = 'active';
      conversation.requestedBy = null;
      conversation.contextType = 'book';
      conversation.contextTitle = targetBook.title || conversation.contextTitle;
    }

    const proposalBody = [
      `📚 BOOK EXCHANGE PROPOSAL`,
      `Target Book: "${targetBook.title}" (${targetBook.exchangeOnly ? 'Exchange Only' : 'PKR ' + targetBook.price})`,
      proposedBook ? `Offering Trade: "${proposedBook.title}" by ${proposedBook.author} (${proposedBook.condition})` : `Proposing direct exchange inquiry`,
      note ? `Note: ${note}` : null
    ].filter(Boolean).join('\n');

    const message = new Message({
      conversation: conversation._id,
      sender: req.user._id,
      text: proposalBody,
      readBy: [req.user._id]
    });
    await message.save();

    conversation.lastMessage = {
      text: `📚 Exchange Proposal: ${targetBook.title}`,
      sender: req.user._id,
      createdAt: new Date()
    };
    await conversation.save();

    // Create Notification and push
    await createAppNotification({
      userId: targetBook.seller._id,
      type: 'book_exchange_proposal',
      module: 'books',
      title: '📚 New Book Exchange Proposal!',
      body: `${req.user.name} proposed a trade for "${targetBook.title}"`,
      refId: targetBook._id,
      actor: req.user._id,
      data: { conversationId: conversation._id, bookId: targetBook._id, type: 'book_exchange_proposal' },
      preferenceKey: 'bookInquiries'
    });

    res.status(201).json({
      message: 'Exchange proposal submitted to seller!',
      conversationId: conversation._id,
      recipientId: targetBook.seller._id,
      recipientName: targetBook.seller.name,
      proposalText: proposalBody
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/books/:id/save - Toggle saved book (wishlist)
exports.toggleSaveBook = async (req, res, next) => {
  try {
    const bookId = req.params.id;
    const user = await User.findById(req.user._id);

    const isAlreadySaved = user.savedBooks?.some(id => id.toString() === bookId);

    if (isAlreadySaved) {
      user.savedBooks = user.savedBooks.filter(id => id.toString() !== bookId);
    } else {
      if (!user.savedBooks) user.savedBooks = [];
      user.savedBooks.push(bookId);
    }

    await user.save();
    res.status(200).json({
      isSaved: !isAlreadySaved,
      message: !isAlreadySaved ? 'Book added to wishlist' : 'Book removed from wishlist'
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/books/saved - Get all wishlisted books for current user
exports.getSavedBooks = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).populate({
      path: 'savedBooks',
      populate: { path: 'seller', select: 'name email avatarUrl phone communityRating' }
    });

    const formattedSaved = (user.savedBooks || []).map(b => {
      if (!b || b.isDeleted || !b.isActive) {
        return {
          _id: b?._id || 'deleted',
          title: b?.title || 'Listing Removed',
          author: b?.author || 'N/A',
          isNoLongerAvailable: true,
          status: 'unavailable'
        };
      }
      return {
        ...b.toObject(),
        isNoLongerAvailable: b.status === 'sold'
      };
    });

    res.status(200).json({ savedBooks: formattedSaved });
  } catch (error) {
    next(error);
  }
};

// GET /api/books/seller/stale-check - Check seller listings >14 days old
exports.getStaleListings = async (req, res, next) => {
  try {
    const fourteenDaysAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
    
    const staleBooks = await Book.find({
      seller: req.user._id,
      status: 'available',
      createdAt: { $lte: fourteenDaysAgo }
    }).sort({ createdAt: 1 });

    res.status(200).json({
      hasStaleListings: staleBooks.length > 0,
      staleBooks
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/books/saved-searches - Create saved search / price alert
exports.createSavedSearch = async (req, res, next) => {
  try {
    const { courseCode, semester, condition, maxPrice, q } = req.body;

    const normalized = courseCode ? Book.normalizeCourseCode(courseCode) : undefined;

    const savedSearch = new SavedSearch({
      user: req.user._id,
      module: 'book',
      courseCode: normalized,
      semester,
      condition,
      maxPrice: maxPrice ? Number(maxPrice) : undefined,
      q
    });

    await savedSearch.save();
    res.status(201).json({ message: 'Saved search created successfully', savedSearch });
  } catch (error) {
    next(error);
  }
};

// GET /api/books/saved-searches - List user's saved searches
exports.getSavedSearches = async (req, res, next) => {
  try {
    const savedSearches = await SavedSearch.find({
      user: req.user._id,
      module: 'book',
      isActive: true
    }).sort({ createdAt: -1 });

    res.status(200).json({ savedSearches });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/books/saved-searches/:id - Delete saved search
exports.deleteSavedSearch = async (req, res, next) => {
  try {
    const savedSearch = await SavedSearch.findOneAndDelete({
      _id: req.params.id,
      user: req.user._id
    });

    if (!savedSearch) {
      return res.status(404).json({ error: 'Saved search not found' });
    }

    res.status(200).json({ message: 'Saved search removed' });
  } catch (error) {
    next(error);
  }
};
