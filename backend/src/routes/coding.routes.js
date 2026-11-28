const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const academicPostRateLimiter = require('../middleware/academicRateLimit.middleware');
const CodingQuestion = require('../models/CodingQuestion');
const CodingAnswer = require('../models/CodingAnswer');
const Notification = require('../models/Notification');
const User = require('../models/User');
const { sendPushNotification, createAppNotification } = require('../services/push.service');

// GET /api/coding/saved - get wishlisted coding questions for current user (must be before /:id)
router.get('/saved', protect, async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).populate({
      path: 'savedQuestions',
      populate: { path: 'author', select: 'name email avatarUrl department yearOfStudy' }
    });

    const saved = (user?.savedQuestions || []).filter(Boolean);
    res.status(200).json({ questions: saved });
  } catch (err) {
    next(err);
  }
});

// GET /api/coding/similar - find similar questions for duplicate-question hint (must be before /:id)
router.get('/similar', protect, async (req, res, next) => {
  try {
    const { q } = req.query;
    if (!q || q.trim().length < 3) {
      return res.status(200).json({ similarQuestions: [] });
    }

    const trimmed = q.trim();
    const similarQuestions = await CodingQuestion.find({
      isActive: true,
      isDeleted: false,
      title: { $regex: trimmed, $options: 'i' }
    })
      .select('title language course status createdAt')
      .sort({ createdAt: -1 })
      .limit(3);

    res.status(200).json({ similarQuestions });
  } catch (err) {
    next(err);
  }
});

// GET /api/coding/leaderboard - leaderboard with semester filtering, deterministic ties, reputation points
router.get('/leaderboard', protect, async (req, res, next) => {
  try {
    const { semester } = req.query;
    
    let matchUserYear = {};
    if (semester) {
      const sem = parseInt(semester);
      if (sem === 1 || sem === 2) matchUserYear = '1st Year';
      else if (sem === 3 || sem === 4) matchUserYear = '2nd Year';
      else if (sem === 5 || sem === 6) matchUserYear = '3rd Year';
      else if (sem === 7 || sem === 8) matchUserYear = '4th Year';
    }

    // Pipeline:
    // 1. Find solved questions
    // 2. Lookup answer (must be active and not deleted)
    // 3. Group by author to count solved questions
    // 4. Lookup user (must be active and not deleted, match semester filter)
    // 5. Compute points = (solvedCount * 10) + reputationPoints
    // 6. Sort deterministically by points desc, solvedCount desc, name asc, id asc
    const pipeline = [
      {
        $match: {
          status: 'solved',
          solvedAnswerId: { $ne: null },
          isActive: true,
          isDeleted: false
        }
      },
      {
        $lookup: {
          from: 'codinganswers',
          let: { answerId: '$solvedAnswerId' },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ['$_id', '$$answerId'] },
                    { $eq: ['$isDeleted', false] },
                    { $ne: ['$isActive', false] }
                  ]
                }
              }
            }
          ],
          as: 'answer'
        }
      },
      { $unwind: '$answer' },
      {
        $group: {
          _id: '$answer.author',
          solvedCount: { $sum: 1 }
        }
      },
      {
        $lookup: {
          from: 'users',
          let: { userId: '$_id' },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ['$_id', '$$userId'] },
                    { $eq: ['$isDeleted', false] },
                    { $ne: ['$isActive', false] }
                  ]
                }
              }
            }
          ],
          as: 'user'
        }
      },
      { $unwind: '$user' }
    ];

    if (matchUserYear && typeof matchUserYear === 'string') {
      pipeline.push({
        $match: { 'user.yearOfStudy': matchUserYear }
      });
    }

    pipeline.push(
      {
        $addFields: {
          points: {
            $add: [
              { $multiply: ['$solvedCount', 10] },
              { $ifNull: ['$user.reputationPoints', 0] }
            ]
          }
        }
      },
      {
        $sort: {
          points: -1,
          solvedCount: -1,
          'user.name': 1,
          _id: 1
        }
      },
      {
        $project: {
          _id: 1,
          solvedCount: 1,
          points: 1,
          'user.name': 1,
          'user.email': 1,
          'user.avatarUrl': 1,
          'user.department': 1,
          'user.yearOfStudy': 1
        }
      }
    );

    const leaderboard = await CodingQuestion.aggregate(pipeline);

    res.status(200).json({ leaderboard });
  } catch (err) {
    next(err);
  }
});

// GET /api/coding - list questions with filters
router.get('/', protect, async (req, res, next) => {
  try {
    const { q, language, course, status } = req.query;
    let query = { isActive: true, isDeleted: false };

    if (language) {
      query.language = { $regex: new RegExp(`^${language.trim()}$`, 'i') };
    }

    if (course) {
      query.course = { $regex: new RegExp(`^${course.trim()}$`, 'i') };
    }

    if (status && status !== 'all') {
      query.status = status;
    }

    if (q) {
      query.$or = [
        { title: { $regex: q, $options: 'i' } },
        { codeSnippet: { $regex: q, $options: 'i' } }
      ];
    }

    const questionsList = await CodingQuestion.find(query)
      .populate('author', 'name email avatarUrl department yearOfStudy')
      .sort({ createdAt: -1 });

    const questions = await Promise.all(questionsList.map(async (question) => {
      const answerCount = await CodingAnswer.countDocuments({
        question: question._id,
        isActive: true,
        isDeleted: false
      });
      return {
        ...question.toObject(),
        answerCount
      };
    }));

    res.status(200).json({ questions });
  } catch (err) {
    next(err);
  }
});

// POST /api/coding - ask question
router.post('/', protect, academicPostRateLimiter, async (req, res, next) => {
  try {
    const { title, language, course, codeSnippet, errorMessage, screenshots } = req.body;

    if (!title || title.trim().length < 15 || title.trim().length > 150) {
      return res.status(400).json({ error: 'Title must be between 15 and 150 characters.' });
    }
    if (!language || !language.trim()) {
      return res.status(400).json({ error: 'Language is required.' });
    }
    if (!course || !course.trim()) {
      return res.status(400).json({ error: 'Course is required.' });
    }

    // Length checks for code and errors
    if (codeSnippet && codeSnippet.length > 10000) {
      return res.status(400).json({ error: 'Code snippet cannot exceed 10,000 characters.' });
    }
    if (errorMessage && errorMessage.length > 3000) {
      return res.status(400).json({ error: 'Error message cannot exceed 3,000 characters.' });
    }

    const question = new CodingQuestion({
      author: req.user._id,
      title: title.trim(),
      language: language.trim(),
      course: course.trim(),
      codeSnippet: codeSnippet || '',
      errorMessage: errorMessage ? errorMessage.trim() : '',
      screenshots: Array.isArray(screenshots) ? screenshots : []
    });

    await question.save();

    const populatedQuestion = await CodingQuestion.findById(question._id)
      .populate('author', 'name email avatarUrl department yearOfStudy');

    res.status(201).json({ question: populatedQuestion });
  } catch (err) {
    next(err);
  }
});

// GET /api/coding/:id - get question with answers
router.get('/:id', protect, async (req, res, next) => {
  try {
    const question = await CodingQuestion.findById(req.params.id)
      .populate('author', 'name email avatarUrl department yearOfStudy')
      .populate({
        path: 'solvedAnswerId',
        populate: { path: 'author', select: 'name email avatarUrl department yearOfStudy' }
      });

    if (!question || question.isDeleted) {
      return res.status(404).json({ error: 'Question not found.' });
    }

    const answers = await CodingAnswer.find({
      question: question._id,
      isActive: true,
      isDeleted: false
    })
      .populate('author', 'name email avatarUrl department yearOfStudy')
      .sort({ createdAt: 1 });

    res.status(200).json({ question, answers });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/coding/:id - delete coding question (only when question has NO answers)
router.delete('/:id', protect, async (req, res, next) => {
  try {
    const question = await CodingQuestion.findById(req.params.id);
    if (!question || question.isDeleted) {
      return res.status(404).json({ error: 'Question not found.' });
    }

    if (question.author.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Not authorized to delete this question.' });
    }

    const answerCount = await CodingAnswer.countDocuments({
      question: question._id,
      isActive: true,
      isDeleted: false
    });

    if (answerCount > 0) {
      return res.status(400).json({ error: 'Cannot delete a question that already has answers' });
    }

    question.isDeleted = true;
    question.isActive = false;
    await question.save();

    res.status(200).json({ message: 'Question deleted successfully.' });
  } catch (err) {
    next(err);
  }
});

// POST /api/coding/:id/answer - answer question
router.post('/:id/answer', protect, async (req, res, next) => {
  try {
    const question = await CodingQuestion.findById(req.params.id);
    if (!question || question.isDeleted) {
      return res.status(404).json({ error: 'Question not found.' });
    }

    const { text, codeSnippet } = req.body;
    if (!text || text.trim().length < 20) {
      return res.status(400).json({ error: 'Answer must be at least 20 characters long.' });
    }
    if (text.length > 5000) {
      return res.status(400).json({ error: 'Answer cannot exceed 5,000 characters.' });
    }
    if (codeSnippet && codeSnippet.length > 10000) {
      return res.status(400).json({ error: 'Code snippet cannot exceed 10,000 characters.' });
    }

    const answer = new CodingAnswer({
      question: question._id,
      author: req.user._id,
      text: text.trim(),
      codeSnippet: codeSnippet || ''
    });

    await answer.save();

    // Notify question author if not answering own question
    if (question.author.toString() !== req.user._id.toString()) {
      await createAppNotification({
        userId: question.author,
        type: 'coding_answer',
        module: 'academic',
        title: 'New Answer on Your Question',
        body: `${req.user.name} answered your question: ${question.title}`,
        refId: question._id,
        actor: req.user._id,
        data: { type: 'coding_answer', questionId: question._id },
        preferenceKey: 'academicActivity'
      });
    }

    const populatedAnswer = await CodingAnswer.findById(answer._id)
      .populate('author', 'name email avatarUrl department yearOfStudy');

    res.status(201).json({ answer: populatedAnswer });
  } catch (err) {
    next(err);
  }
});

// PUT /api/coding/:id/solve/:answerId - mark answer as solved (strictly checks author, unsolved, and answer belongs to question)
router.put('/:id/solve/:answerId', protect, async (req, res, next) => {
  try {
    const question = await CodingQuestion.findById(req.params.id);
    if (!question || question.isDeleted) {
      return res.status(404).json({ error: 'Question not found.' });
    }

    // Only the question author can mark solved
    if (question.author.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Only question author can mark solved' });
    }

    // Must be currently unsolved
    if (question.status === 'solved') {
      return res.status(400).json({ error: 'Question is already solved.' });
    }

    const answer = await CodingAnswer.findById(req.params.answerId);
    if (!answer || answer.isDeleted) {
      return res.status(404).json({ error: 'Answer not found.' });
    }

    // Strict validation: answer MUST belong to THIS question
    if (answer.question.toString() !== question._id.toString()) {
      return res.status(400).json({ error: 'Answer does not belong to this question' });
    }

    question.status = 'solved';
    question.solvedAnswerId = answer._id;
    await question.save();

    // Award answer author +10 reputation points
    await User.findByIdAndUpdate(answer.author, { $inc: { reputationPoints: 10 } });

    // Create Notification and Push for the answer author
    await createAppNotification({
      userId: answer.author,
      type: 'coding_solved',
      module: 'academic',
      title: 'Answer Marked as Solved ✅',
      body: `Your answer was marked as the solution to: ${question.title}`,
      refId: question._id,
      actor: req.user._id,
      data: { type: 'coding_solved', questionId: question._id },
      preferenceKey: 'academicActivity'
    });

    res.status(200).json({ message: 'Question marked as solved successfully.', question });
  } catch (err) {
    next(err);
  }
});

// POST /api/coding/answer/:id/vote - upvote an answer (cannot vote on own answer, awards +2 reputation points)
router.post('/answer/:id/vote', protect, async (req, res, next) => {
  try {
    const answer = await CodingAnswer.findById(req.params.id);
    if (!answer || answer.isDeleted) {
      return res.status(404).json({ error: 'Answer not found.' });
    }

    if (answer.author.toString() === req.user._id.toString()) {
      return res.status(403).json({ error: 'You cannot upvote your own answer.' });
    }

    const userId = req.user._id;
    const isAlreadyUpvoted = answer.upvotes.map(id => id.toString()).includes(userId.toString());

    if (isAlreadyUpvoted) {
      // Toggle off upvote -> decrement 2 points
      answer.upvotes = answer.upvotes.filter(id => id.toString() !== userId.toString());
      await User.findByIdAndUpdate(answer.author, { $inc: { reputationPoints: -2 } });
    } else {
      // Add upvote -> award 2 points
      answer.upvotes.push(userId);
      await User.findByIdAndUpdate(answer.author, { $inc: { reputationPoints: 2 } });
    }

    await answer.save();
    res.status(200).json({ upvotes: answer.upvotes });
  } catch (err) {
    next(err);
  }
});

// POST /api/coding/:id/save - toggle saved question bookmark
router.post('/:id/save', protect, async (req, res, next) => {
  try {
    const question = await CodingQuestion.findById(req.params.id);
    if (!question || question.isDeleted) {
      return res.status(404).json({ error: 'Question not found.' });
    }

    const user = await User.findById(req.user._id);
    const questionIdStr = question._id.toString();
    const isSaved = (user.savedQuestions || []).some(id => id.toString() === questionIdStr);

    if (isSaved) {
      user.savedQuestions = (user.savedQuestions || []).filter(id => id.toString() !== questionIdStr);
      await user.save();
      return res.status(200).json({ saved: false, message: 'Question removed from bookmarks.' });
    } else {
      user.savedQuestions = user.savedQuestions || [];
      user.savedQuestions.push(question._id);
      await user.save();
      return res.status(200).json({ saved: true, message: 'Question saved to bookmarks.' });
    }
  } catch (err) {
    next(err);
  }
});

module.exports = router;
