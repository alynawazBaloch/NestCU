const mongoose = require('mongoose');
const TechItem = require('../models/TechItem');
const User = require('../models/User');
const Notification = require('../models/Notification');
const Offer = require('../models/Offer');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const { createAppNotification } = require('../services/push.service');
const { uploadImageBuffer } = require('../services/cloudinary.service');

// GET /api/tech - List all tech items with multi-criteria and spec filtering
exports.getTechItems = async (req, res, next) => {
  try {
    const { 
      category, 
      condition, 
      priceMin, 
      priceMax, 
      q, 
      status, 
      seller,
      brand,
      minRam,
      storage,
      accessoryType,
      hasWarranty,
      hasReceipt,
      isBundle
    } = req.query;

    const filter = { status: status || 'available' };

    if (seller) filter.seller = seller;
    if (category && category !== 'All') filter.category = category;
    if (condition) filter.condition = condition;

    if (priceMin || priceMax) {
      filter.price = {};
      if (priceMin) filter.price.$gte = parseInt(priceMin);
      if (priceMax) filter.price.$lte = parseInt(priceMax);
    }

    // Spec-based filtering
    if (brand) {
      filter['specs.brand'] = new RegExp(brand, 'i');
    }
    if (minRam) {
      filter['specs.ram'] = { $gte: parseInt(minRam) };
    }
    if (storage) {
      filter['specs.storage'] = new RegExp(storage, 'i');
    }
    if (accessoryType) {
      filter['specs.accessoryType'] = new RegExp(accessoryType, 'i');
    }
    if (hasWarranty === 'true' || hasWarranty === true) {
      filter.hasWarranty = true;
    }
    if (hasReceipt === 'true' || hasReceipt === true) {
      filter.hasReceipt = true;
    }
    if (isBundle === 'true' || isBundle === true) {
      filter.isBundle = true;
    }

    if (q) {
      filter.$or = [
        { name: new RegExp(q, 'i') },
        { description: new RegExp(q, 'i') },
        { 'specs.brand': new RegExp(q, 'i') },
        { 'specs.processor': new RegExp(q, 'i') },
        { 'specs.model': new RegExp(q, 'i') }
      ];
    }

    const techItems = await TechItem.find(filter)
      .populate('seller', 'name email avatarUrl phone communityRating')
      .sort({ createdAt: -1 })
      .lean();

    const itemIds = techItems.map(t => t._id);
    const offerCounts = await Offer.aggregate([
      { $match: { techItem: { $in: itemIds }, status: 'pending', isActive: true, isDeleted: false } },
      { $group: { _id: '$techItem', count: { $sum: 1 } } }
    ]);

    const countMap = {};
    offerCounts.forEach(c => {
      countMap[c._id.toString()] = c.count;
    });

    const formattedItems = techItems.map(item => ({
      ...item,
      pendingOffersCount: countMap[item._id.toString()] || 0
    }));

    res.status(200).json({ techItems: formattedItems });
  } catch (error) {
    next(error);
  }
};

// POST /api/tech - Create tech listing
exports.createTechItem = async (req, res, next) => {
  try {
    const { 
      name, 
      category, 
      condition, 
      price, 
      description, 
      photos,
      specs,
      hasReceipt,
      hasWarranty,
      warrantyUntil,
      workingConditionChecklist,
      isBundle,
      bundleItems
    } = req.body;

    if (!name || !category || !condition || price === undefined) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const parsedPrice = Number(price);
    if (isNaN(parsedPrice) || parsedPrice <= 0) {
      return res.status(400).json({ error: 'Price must be greater than 0' });
    }

    // Validate structured specs
    let parsedSpecs = {};
    if (specs) {
      if (typeof specs === 'string') {
        try {
          parsedSpecs = JSON.parse(specs);
        } catch {
          parsedSpecs = {};
        }
      } else {
        parsedSpecs = { ...specs };
      }
      
      if (parsedSpecs.ram !== undefined && parsedSpecs.ram !== null && parsedSpecs.ram !== '') {
        const ramNum = Number(parsedSpecs.ram);
        if (isNaN(ramNum) || ramNum <= 0 || ramNum > 256) {
          return res.status(400).json({ error: 'Invalid RAM value. Must be between 1 and 256 GB.' });
        }
        parsedSpecs.ram = ramNum;
      }

      if (parsedSpecs.batteryHealth !== undefined && parsedSpecs.batteryHealth !== null && parsedSpecs.batteryHealth !== '') {
        const batNum = Number(parsedSpecs.batteryHealth);
        if (isNaN(batNum) || batNum < 0 || batNum > 100) {
          return res.status(400).json({ error: 'Invalid battery health. Must be between 0% and 100%.' });
        }
        parsedSpecs.batteryHealth = batNum;
      }

      if (parsedSpecs.yearOfPurchase !== undefined && parsedSpecs.yearOfPurchase !== null && parsedSpecs.yearOfPurchase !== '') {
        const yrNum = Number(parsedSpecs.yearOfPurchase);
        const currentYear = new Date().getFullYear();
        if (isNaN(yrNum) || yrNum < 2000 || yrNum > currentYear + 1) {
          return res.status(400).json({ error: `Invalid year of purchase. Must be between 2000 and ${currentYear + 1}.` });
        }
        parsedSpecs.yearOfPurchase = yrNum;
      }
    }

    const collectPhotoUrls = (val) => {
      if (!val) return [];
      if (Array.isArray(val)) return val;
      if (typeof val === 'string') {
        const trimmed = val.trim();
        if (!trimmed) return [];
        if (trimmed.startsWith('[')) {
          try {
            const parsed = JSON.parse(trimmed);
            return Array.isArray(parsed) ? parsed : [];
          } catch {
            return [];
          }
        }
        return [trimmed];
      }
      return [];
    };

    const photoList = collectPhotoUrls(photos)
      .map(u => (typeof u === 'string' ? u.trim() : ''))
      .filter(u => /^https?:\/\//i.test(u));

    const filesToUpload = req.files && req.files.length > 0 ? req.files : (req.file ? [req.file] : []);
    if (filesToUpload.length > 0) {
      try {
        const uploadedUrls = await Promise.all(
          filesToUpload.map(f => uploadImageBuffer(f.buffer, { folder: 'nestcu/tech' }))
        );
        photoList.push(...uploadedUrls);
      } catch (uploadErr) {
        console.error('Tech photos upload error:', uploadErr);
        return res.status(502).json({ error: 'Photo upload failed, please try again' });
      }
    }

    const isBundleListing = isBundle === 'true' || isBundle === true;
    let parsedBundleItems = [];
    if (isBundleListing && bundleItems) {
      if (Array.isArray(bundleItems)) {
        parsedBundleItems = bundleItems;
      } else if (typeof bundleItems === 'string') {
        const trimmed = bundleItems.trim();
        if (trimmed.startsWith('[')) {
          try {
            const parsed = JSON.parse(trimmed);
            if (Array.isArray(parsed)) parsedBundleItems = parsed;
          } catch {
            parsedBundleItems = [];
          }
        } else {
          parsedBundleItems = trimmed.split(',').map(s => s.trim()).filter(Boolean);
        }
      }
    }

    let parsedChecklist = {};
    if (typeof workingConditionChecklist === 'string') {
      try {
        parsedChecklist = JSON.parse(workingConditionChecklist);
      } catch {
        parsedChecklist = {};
      }
    } else if (workingConditionChecklist && typeof workingConditionChecklist === 'object') {
      parsedChecklist = workingConditionChecklist;
    }

    const techItem = new TechItem({
      seller: req.user._id,
      name: name.trim(),
      category,
      condition,
      price: parsedPrice,
      photos: photoList,
      description: description ? description.trim() : '',
      specs: parsedSpecs,
      hasReceipt: hasReceipt === 'true' || hasReceipt === true,
      hasWarranty: hasWarranty === 'true' || hasWarranty === true,
      warrantyUntil: warrantyUntil || undefined,
      workingConditionChecklist: parsedChecklist,
      isBundle: isBundleListing,
      bundleItems: parsedBundleItems,
      status: 'available',
      isActive: true,
      isDeleted: false
    });

    await techItem.save();

    // Increment user listings count
    await User.findByIdAndUpdate(req.user._id, {
      $inc: { 'listingsCount.tech': 1 }
    });

    res.status(201).json({ message: 'Tech item listed successfully', techItem });
  } catch (error) {
    next(error);
  }
};

// GET /api/tech/:id - Get tech item detail
exports.getTechItemById = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: 'Tech item not found' });
    }
    const techItem = await TechItem.findById(req.params.id)
      .populate('seller', 'name email avatarUrl phone department yearOfStudy communityRating')
      .lean();
    if (!techItem || techItem.isDeleted) {
      return res.status(404).json({ error: 'Tech item not found' });
    }
    res.status(200).json({ success: true, data: techItem, techItem });
  } catch (error) {
    next(error);
  }
};

// PUT /api/tech/:id - Update tech listing with price drop watcher alerts
exports.updateTechItem = async (req, res, next) => {
  try {
    const techItem = await TechItem.findById(req.params.id);
    if (!techItem) {
      return res.status(404).json({ error: 'Tech item not found' });
    }

    if (techItem.seller.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const oldPrice = Number(techItem.price);
    const { price, specs } = req.body;

    if (price !== undefined) {
      const parsedPrice = Number(price);
      if (isNaN(parsedPrice) || parsedPrice <= 0) {
        return res.status(400).json({ error: 'Price must be greater than 0' });
      }
      req.body.price = parsedPrice;

      // Price Drop Trigger: ONLY fire if price actually decreased
      if (parsedPrice < oldPrice) {
        try {
          const watchers = await User.find({
            savedTech: techItem._id,
            _id: { $ne: req.user._id }
          });

          for (const watcher of watchers) {
            await createAppNotification({
              userId: watcher._id,
              type: 'price_drop',
              module: 'tech',
              title: '📉 Tech Price Drop!',
              body: `The price for "${techItem.name}" dropped from PKR ${oldPrice} to PKR ${parsedPrice}!`,
              refId: techItem._id,
              data: { techItemId: techItem._id, type: 'price_drop' },
              preferenceKey: 'techInquiries'
            });
          }
        } catch (notifErr) {
          console.error('Error sending price drop alerts:', notifErr.message);
        }
      }
    }

    if (specs && specs.ram !== undefined && specs.ram !== null && specs.ram !== '') {
      const ramNum = Number(specs.ram);
      if (isNaN(ramNum) || ramNum <= 0 || ramNum > 256) {
        return res.status(400).json({ error: 'Invalid RAM value. Must be between 1 and 256 GB.' });
      }
    }

    Object.assign(techItem, req.body);
    await techItem.save();

    res.status(200).json({ message: 'Tech item updated successfully', techItem });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/tech/:id - Soft delete
exports.deleteTechItem = async (req, res, next) => {
  try {
    const techItem = await TechItem.findById(req.params.id);
    if (!techItem) {
      return res.status(404).json({ error: 'Tech item not found' });
    }

    if (techItem.seller.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    techItem.isActive = false;
    techItem.isDeleted = true;
    await techItem.save();

    await User.findByIdAndUpdate(techItem.seller, {
      $inc: { 'listingsCount.tech': -1 }
    }).catch(() => {});

    res.status(200).json({ message: 'Tech listing deleted' });
  } catch (error) {
    next(error);
  }
};

// PUT /api/tech/:id/status - Update item status
exports.updateTechItemStatus = async (req, res, next) => {
  try {
    const { status } = req.body;
    if (!['available', 'sold'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    const techItem = await TechItem.findById(req.params.id);
    if (!techItem) {
      return res.status(404).json({ error: 'Tech item not found' });
    }

    if (techItem.seller.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    techItem.status = status;
    await techItem.save();

    // Auto-close pending/countered offers when marked sold
    if (status === 'sold') {
      await Offer.updateMany(
        { techItem: techItem._id, status: { $in: ['pending', 'countered'] } },
        { status: 'closed' }
      );
    }

    res.status(200).json({ message: 'Tech item status updated', techItem });
  } catch (error) {
    next(error);
  }
};

// POST /api/tech/:id/save - Toggle saved tech (wishlist)
exports.toggleSaveTech = async (req, res, next) => {
  try {
    const techId = req.params.id;
    const user = await User.findById(req.user._id);

    if (!user.savedTech) user.savedTech = [];
    const isAlreadySaved = user.savedTech.some(id => id.toString() === techId);

    if (isAlreadySaved) {
      user.savedTech = user.savedTech.filter(id => id.toString() !== techId);
    } else {
      user.savedTech.push(techId);
    }

    await user.save();
    res.status(200).json({
      isSaved: !isAlreadySaved,
      message: !isAlreadySaved ? 'Tech item added to wishlist' : 'Tech item removed from wishlist'
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/tech/saved - Get all wishlisted tech items for current user
exports.getSavedTech = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).populate({
      path: 'savedTech',
      populate: { path: 'seller', select: 'name email avatarUrl phone communityRating' }
    });

    const formattedSaved = (user.savedTech || []).map(t => {
      if (!t || t.isDeleted || !t.isActive) {
        return {
          _id: t?._id || 'deleted',
          name: t?.name || 'Listing Removed',
          isNoLongerAvailable: true,
          status: 'unavailable'
        };
      }
      return t;
    });

    res.status(200).json({ savedTech: formattedSaved });
  } catch (error) {
    next(error);
  }
};

// POST /api/tech/:id/offers - Buyer submits offer
exports.createOffer = async (req, res, next) => {
  try {
    const { amount, message } = req.body;
    const techItemId = req.params.id;

    const techItem = await TechItem.findById(techItemId);
    if (!techItem) {
      return res.status(404).json({ error: 'Tech item not found' });
    }

    if (techItem.seller.toString() === req.user._id.toString()) {
      return res.status(400).json({ error: 'Cannot make an offer on your own item' });
    }

    const parsedAmount = Number(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      return res.status(400).json({ error: 'Offer amount must be greater than 0' });
    }

    const offer = new Offer({
      techItem: techItem._id,
      buyer: req.user._id,
      seller: techItem.seller,
      amount: parsedAmount,
      message: message ? message.trim() : '',
      status: 'pending'
    });
    await offer.save();

    // Create or retrieve chat conversation between buyer and seller
    let conversation = await Conversation.findOne({
      participants: { $all: [req.user._id, techItem.seller], $size: 2 },
      'context.module': 'tech',
      'context.refId': techItem._id
    });

    if (!conversation) {
      conversation = new Conversation({
        participants: [req.user._id, techItem.seller],
        context: {
          module: 'tech',
          refId: techItem._id
        },
        contextType: 'tech',
        contextTitle: techItem.name || techItem.title || 'Tech Offer',
        requestStatus: 'active',
        requestedBy: null,
        unreadCounts: {
          [req.user._id.toString()]: 0,
          [techItem.seller.toString()]: 0
        }
      });
      await conversation.save();
    } else if (conversation.requestStatus !== 'active') {
      conversation.requestStatus = 'active';
      conversation.requestedBy = null;
      conversation.contextType = 'tech';
      conversation.contextTitle = techItem.name || techItem.title || conversation.contextTitle;
    }

    const offerText = `💰 Offer: PKR ${parsedAmount.toLocaleString()}${message ? ` - "${message.trim()}"` : ''}`;
    const chatMsg = new Message({
      conversation: conversation._id,
      sender: req.user._id,
      text: offerText
    });
    await chatMsg.save();

    conversation.lastMessage = {
      text: offerText,
      sender: req.user._id,
      createdAt: chatMsg.createdAt
    };
    await conversation.save();

    // Send Notification to Seller
    await createAppNotification({
      userId: techItem.seller,
      type: 'tech_inquiry',
      module: 'tech',
      title: '💰 New Offer on Tech Listing!',
      body: `${req.user.name || 'A buyer'} made an offer of PKR ${parsedAmount.toLocaleString()} on "${techItem.name}".`,
      refId: techItem._id,
      actor: req.user._id,
      data: { techItemId: techItem._id, offerId: offer._id, conversationId: conversation._id, type: 'tech_offer' },
      preferenceKey: 'techInquiries'
    });

    const populatedOffer = await Offer.findById(offer._id)
      .populate('buyer', 'name email avatarUrl')
      .populate('seller', 'name email avatarUrl');

    res.status(201).json({
      message: 'Offer submitted successfully',
      offer: populatedOffer,
      conversationId: conversation._id
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/tech/:id/offers - List offers on a tech item
exports.getOffers = async (req, res, next) => {
  try {
    const techItemId = req.params.id;
    const techItem = await TechItem.findById(techItemId);
    if (!techItem) {
      return res.status(404).json({ error: 'Tech item not found' });
    }

    const isSeller = techItem.seller.toString() === req.user._id.toString();
    const query = { techItem: techItemId };
    if (!isSeller) {
      query.buyer = req.user._id;
    }

    const offers = await Offer.find(query)
      .populate('buyer', 'name email avatarUrl phone')
      .populate('seller', 'name email avatarUrl phone')
      .sort({ createdAt: -1 });

    res.status(200).json({ offers });
  } catch (error) {
    next(error);
  }
};

// PUT /api/tech/:id/offers/:offerId - Accept, decline, or counter offer
exports.updateOffer = async (req, res, next) => {
  try {
    const { action, counterAmount } = req.body;
    const { id: techItemId, offerId } = req.params;

    if (!['accept', 'decline', 'counter'].includes(action)) {
      return res.status(400).json({ error: 'Invalid action. Must be accept, decline, or counter' });
    }

    const offer = await Offer.findOne({ _id: offerId, techItem: techItemId });
    if (!offer) {
      return res.status(404).json({ error: 'Offer not found' });
    }

    const isSeller = offer.seller.toString() === req.user._id.toString();
    const isBuyer = offer.buyer.toString() === req.user._id.toString();

    if (offer.status === 'pending') {
      if (!isSeller) {
        return res.status(403).json({ error: 'Forbidden: Only the seller can accept, decline, or counter a pending offer' });
      }
    } else if (offer.status === 'countered') {
      if (!isBuyer && !isSeller) {
        return res.status(403).json({ error: 'Forbidden' });
      }
    } else {
      return res.status(400).json({ error: `Cannot modify an offer with status '${offer.status}'` });
    }

    let msgText = '';

    if (action === 'accept') {
      offer.status = 'accepted';
      const agreedAmount = offer.counterAmount || offer.amount;
      msgText = `✅ Offer Accepted — PKR ${agreedAmount.toLocaleString()}`;
    } else if (action === 'decline') {
      offer.status = 'declined';
      msgText = `❌ Offer Declined`;
    } else if (action === 'counter') {
      if (!isSeller) {
        return res.status(403).json({ error: 'Forbidden: Only the seller can propose a counter-offer' });
      }
      const parsedCounter = Number(counterAmount);
      if (isNaN(parsedCounter) || parsedCounter <= 0) {
        return res.status(400).json({ error: 'Counter amount must be greater than 0' });
      }
      offer.counterAmount = parsedCounter;
      offer.status = 'countered';
      msgText = `🔄 Counter-Offer: PKR ${parsedCounter.toLocaleString()}`;
    }

    await offer.save();

    // Post update in conversation
    try {
      const conversation = await Conversation.findOne({
        participants: { $all: [offer.buyer, offer.seller], $size: 2 },
        'context.module': 'tech',
        'context.refId': offer.techItem
      });
      if (conversation) {
        const updateMsg = new Message({
          conversation: conversation._id,
          sender: req.user._id,
          text: msgText
        });
        await updateMsg.save();
        conversation.lastMessage = {
          text: msgText,
          sender: req.user._id,
          createdAt: updateMsg.createdAt
        };
        await conversation.save();
      }
    } catch (chatErr) {
      console.error('Error posting offer update chat message:', chatErr);
    }

    const populatedOffer = await Offer.findById(offer._id)
      .populate('buyer', 'name email avatarUrl')
      .populate('seller', 'name email avatarUrl');

    res.status(200).json({ message: `Offer ${action}ed successfully`, offer: populatedOffer });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/tech/:id/offers/:offerId - Buyer withdraws pending offer
exports.withdrawOffer = async (req, res, next) => {
  try {
    const { id: techItemId, offerId } = req.params;
    const offer = await Offer.findOne({ _id: offerId, techItem: techItemId });
    if (!offer) {
      return res.status(404).json({ error: 'Offer not found' });
    }

    if (offer.buyer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Forbidden: You can only withdraw your own offer' });
    }

    if (offer.status !== 'pending') {
      return res.status(400).json({ error: 'Cannot withdraw an offer that is no longer pending' });
    }

    offer.status = 'withdrawn';
    await offer.save();

    // Post in conversation
    try {
      const conversation = await Conversation.findOne({
        participants: { $all: [offer.buyer, offer.seller], $size: 2 },
        'context.module': 'tech',
        'context.refId': offer.techItem
      });
      if (conversation) {
        const withdrawMsg = new Message({
          conversation: conversation._id,
          sender: req.user._id,
          text: `🚫 Offer withdrawn`
        });
        await withdrawMsg.save();
        conversation.lastMessage = {
          text: withdrawMsg.text,
          sender: req.user._id,
          createdAt: withdrawMsg.createdAt
        };
        await conversation.save();
      }
    } catch (e) {}

    res.status(200).json({ message: 'Offer withdrawn successfully', offer });
  } catch (error) {
    next(error);
  }
};
