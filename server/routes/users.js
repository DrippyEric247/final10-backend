const express = require('express');
const User = require('../models/User');
const Auction = require('../models/Auction');
const SavvyPoint = require('../models/SavvyPoint');
const Alert = require('../models/Alert');
const ProjectAlert = require('../models/ProjectAlert');
const BuildWarsEntry = require('../models/BuildWarsEntry');
const BuildWarsVote = require('../models/BuildWarsVote');
const auth = require('../middleware/auth');

const router = express.Router();

// Claim before playback so two devices opening their first card cannot both autoplay.
router.put('/me/deal-card-flip-tutorial', auth, async (req, res, next) => {
  try {
    const result = await User.updateOne(
      { _id: req.user.id, dealCardFlipTutorialSeen: { $ne: true } },
      { $set: { dealCardFlipTutorialSeen: true } }
    );
    res.json({ play: result.modifiedCount === 1 });
  } catch (error) {
    next(error);
  }
});

// Get user profile
router.get('/:id', async (req, res) => {
  try {
    const user = await User.findById(req.params.id)
      .select('-password -email');

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Get user's auction stats
    const auctionStats = await Auction.aggregate([
      {
        $match: {
          $or: [
            { seller: user._id },
            { winner: user._id }
          ]
        }
      },
      {
        $group: {
          _id: null,
          auctionsCreated: {
            $sum: { $cond: [{ $eq: ['$seller', user._id] }, 1, 0] }
          },
          auctionsWon: {
            $sum: { $cond: [{ $eq: ['$winner', user._id] }, 1, 0] }
          },
          totalBids: {
            $sum: {
              $size: {
                $filter: {
                  input: '$bids',
                  cond: { $eq: ['$$this.bidder', user._id] }
                }
              }
            }
          }
        }
      }
    ]);

    const stats = auctionStats[0] || {
      auctionsCreated: 0,
      auctionsWon: 0,
      totalBids: 0
    };

    res.json({ 
      user,
      stats
    });
  } catch (error) {
    console.error('Get user profile error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get user's auctions
router.get('/:id/auctions', async (req, res) => {
  try {
    const { type = 'all', page = 1, limit = 20 } = req.query;
    
    let filter = {};
    if (type === 'selling') {
      filter = { seller: req.params.id };
    } else if (type === 'bidding') {
      filter = { 'bids.bidder': req.params.id };
    } else if (type === 'won') {
      filter = { winner: req.params.id };
    } else {
      filter = {
        $or: [
          { seller: req.params.id },
          { 'bids.bidder': req.params.id },
          { winner: req.params.id }
        ]
      };
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);

    const auctions = await Auction.find(filter)
      .populate('seller', 'username profileImage')
      .populate('winner', 'username profileImage')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await Auction.countDocuments(filter);

    res.json({
      auctions,
      pagination: {
        current: parseInt(page),
        pages: Math.ceil(total / parseInt(limit)),
        total,
        limit: parseInt(limit)
      }
    });
  } catch (error) {
    console.error('Get user auctions error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Follow/unfollow user
router.post('/:id/follow', auth, async (req, res) => {
  try {
    if (req.params.id === req.user.id.toString()) {
      return res.status(400).json({ message: 'Cannot follow yourself' });
    }

    const user = await User.findById(req.params.id);
    const currentUser = await User.findById(req.user.id);

    if (!user || !currentUser) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Check if already following
    const isFollowing = currentUser.following && 
      currentUser.following.includes(user._id);

    if (isFollowing) {
      // Unfollow
      currentUser.following = currentUser.following.filter(
        id => id.toString() !== user._id.toString()
      );
      user.followers = user.followers.filter(
        id => id.toString() !== currentUser._id.toString()
      );
    } else {
      // Follow
      if (!currentUser.following) currentUser.following = [];
      if (!user.followers) user.followers = [];
      
      currentUser.following.push(user._id);
      user.followers.push(currentUser._id);
    }

    await currentUser.save();
    await user.save();

    res.json({ 
      message: isFollowing ? 'User unfollowed' : 'User followed',
      isFollowing: !isFollowing
    });
  } catch (error) {
    console.error('Follow user error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get user's followers/following
router.get('/:id/followers', async (req, res) => {
  try {
    const user = await User.findById(req.params.id)
      .populate('followers', 'username profileImage')
      .select('followers');

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.json({ followers: user.followers });
  } catch (error) {
    console.error('Get followers error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

router.get('/:id/following', async (req, res) => {
  try {
    const user = await User.findById(req.params.id)
      .populate('following', 'username profileImage')
      .select('following');

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.json({ following: user.following });
  } catch (error) {
    console.error('Get following error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Search users
router.get('/search/users', async (req, res) => {
  try {
    const { q, page = 1, limit = 20 } = req.query;
    
    if (!q || q.trim().length < 2) {
      return res.status(400).json({ message: 'Search query must be at least 2 characters' });
    }

    const filter = {
      $or: [
        { username: { $regex: q, $options: 'i' } },
        { firstName: { $regex: q, $options: 'i' } },
        { lastName: { $regex: q, $options: 'i' } }
      ]
    };

    const skip = (parseInt(page) - 1) * parseInt(limit);

    const users = await User.find(filter)
      .select('username firstName lastName profileImage savvyPoints')
      .sort({ username: 1 })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await User.countDocuments(filter);

    res.json({
      users,
      pagination: {
        current: parseInt(page),
        pages: Math.ceil(total / parseInt(limit)),
        total,
        limit: parseInt(limit)
      }
    });
  } catch (error) {
    console.error('Search users error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get user's referral/invite information
router.get('/invite-earn', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const referralStats = await user.getReferralStats();
    
    // Get referred users
    const referredUsers = await User.find({ referredBy: user._id })
      .select('username profileImage createdAt')
      .sort({ createdAt: -1 })
      .limit(10);

    res.json({
      referralStats,
      referredUsers,
      rewards: {
        referrerReward: 100,
        newUserReward: 50,
        description: 'Earn 100 points for each friend you refer, they get 50 points too!'
      }
    });
  } catch (error) {
    console.error('Get invite earn info error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Generate new referral link
router.post('/generate-referral-link', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Ensure user has a referral code
    if (!user.referralCode) {
      user.referralCode = user._id.toString();
      await user.save();
    }

    const referralLink = user.generateReferralLink();
    const referralStats = await user.getReferralStats();
    
    res.json({
      message: 'Referral link generated successfully',
      referralLink,
      referralCode: user.referralCode,
      referralStats
    });
  } catch (error) {
    console.error('Generate referral link error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Share referral link (track for daily tasks)
router.post('/share-referral', auth, async (req, res) => {
  try {
    const { platform, shareType = 'link' } = req.body;
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const referralLink = user.generateReferralLink();
    
    // Track app sharing for daily tasks
    await user.trackAppShare();
    
    const dailyTasks = user.getDailyTasks();
    
    res.json({
      message: 'Referral shared successfully',
      referralLink,
      platform,
      shareType,
      dailyTasks,
      shareMessage: `Check out Final10 - the smart auction browser! Use my link to get 50 bonus points: ${referralLink}`
    });
  } catch (error) {
    console.error('Share referral error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get referral leaderboard
router.get('/referral-leaderboard', async (req, res) => {
  try {
    const { period = 'week', limit = 20 } = req.query;
    
    let dateFilter = {};
    if (period === 'week') {
      const weekAgo = new Date();
      weekAgo.setDate(weekAgo.getDate() - 7);
      dateFilter = { createdAt: { $gte: weekAgo } };
    } else if (period === 'month') {
      const monthAgo = new Date();
      monthAgo.setMonth(monthAgo.getMonth() - 1);
      dateFilter = { createdAt: { $gte: monthAgo } };
    }

    const leaderboard = await User.aggregate([
      { $match: { referralCountToday: { $gt: 0 }, ...dateFilter } },
      {
        $group: {
          _id: '$_id',
          username: { $first: '$username' },
          profileImage: { $first: '$profileImage' },
          totalReferrals: { $sum: '$referralCountToday' },
          points: { $first: '$points' }
        }
      },
      { $sort: { totalReferrals: -1 } },
      { $limit: parseInt(limit) }
    ]);

    res.json({
      leaderboard,
      period,
      totalUsers: leaderboard.length
    });
  } catch (error) {
    console.error('Get referral leaderboard error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Process referral signup (authenticated catch-up — idempotent)
router.post('/process-referral', auth, async (req, res) => {
  try {
    const { referralCode } = req.body;

    if (!referralCode) {
      return res.status(400).json({ message: 'Referral code is required' });
    }

    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const { getClientIp, getClientUa } = require('../services/referralGuard');
    const { processReferralByCode } = require('../services/referralService');

    const result = await processReferralByCode({
      referee: user,
      referralCode,
      ip: getClientIp(req),
      ua: getClientUa(req),
      req,
    });

    if (result.reason === 'invalid_referral_code') {
      return res.status(400).json({ message: 'Invalid referral code' });
    }

    if (result.duplicate || result.alreadyProcessed) {
      return res.status(409).json({
        message: 'Referral already processed for this account',
        ...result,
      });
    }

    if (result.blocked) {
      return res.status(403).json({
        message: result.reason || 'Referral blocked',
        code: result.code,
      });
    }

    if (result.capped) {
      return res.status(429).json({
        message: 'Referrer daily referral cap reached',
        dailyCap: result.dailyCap,
      });
    }

    if (!result.granted) {
      return res.status(400).json({ message: 'Referral could not be processed', ...result });
    }

    res.json({
      message: 'Referral processed successfully',
      referrerSavvy: result.referrerSavvy,
      refereeSavvy: result.refereeSavvy,
      referrerNewBalance: result.referrerNewBalance,
      refereeNewBalance: result.refereeNewBalance,
    });
  } catch (error) {
    console.error('Process referral error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get user's point summary
router.get('/:id/points', async (req, res) => {
  try {
    const { period = 'all' } = req.query;
    
    let dateFilter = {};
    if (period === 'week') {
      const weekAgo = new Date();
      weekAgo.setDate(weekAgo.getDate() - 7);
      dateFilter = { createdAt: { $gte: weekAgo } };
    } else if (period === 'month') {
      const monthAgo = new Date();
      monthAgo.setMonth(monthAgo.getMonth() - 1);
      dateFilter = { createdAt: { $gte: monthAgo } };
    }

    const pointSummary = await SavvyPoint.aggregate([
      { $match: { user: req.params.id, ...dateFilter } },
      {
        $group: {
          _id: '$type',
          totalPoints: { $sum: '$points' },
          count: { $sum: 1 }
        }
      },
      { $sort: { totalPoints: -1 } }
    ]);

    const user = await User.findById(req.params.id).select('savvyPoints');

    res.json({
      currentBalance: user.savvyPoints,
      summary: pointSummary
    });
  } catch (error) {
    console.error('Get user points error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

/* -------------------------------------------------------------------------- */
/*  Phase C: pinned wins + weekly compare                                     */
/* -------------------------------------------------------------------------- */

// Get a user's pinned wins (the auctions they chose to showcase on their profile).
router.get('/:id/pinned-wins', async (req, res) => {
  try {
    const user = await User.findById(req.params.id)
      .select('pinnedWins username')
      .populate({
        path: 'pinnedWins',
        select: 'title imageUrl currentBid endTime status soldPrice winner',
      })
      .lean();

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.json({
      handle: user.username,
      pinnedWins: user.pinnedWins || [],
    });
  } catch (error) {
    console.error('Get pinned wins error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Update the authenticated user's pinned wins. Body: { auctionIds: [..] }
router.put('/me/pinned-wins', auth, async (req, res) => {
  try {
    const { auctionIds } = req.body || {};
    if (!Array.isArray(auctionIds)) {
      return res.status(400).json({ message: 'auctionIds must be an array' });
    }
    const limited = auctionIds.slice(0, 12); // hard cap on showcase size

    // Verify the auctions actually exist (cheap pre-check; non-blocking).
    const found = await Auction.find({ _id: { $in: limited } }).select('_id').lean();
    const validIds = found.map((a) => a._id);

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    user.pinnedWins = validIds;
    await user.save();

    res.json({ ok: true, pinnedWins: user.pinnedWins });
  } catch (error) {
    console.error('Set pinned wins error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Delete authenticated user's account and related account data.
router.delete('/me', auth, async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;
    const { confirmation } = req.body || {};
    if (String(confirmation || '').toUpperCase() !== 'DELETE') {
      return res.status(400).json({ message: 'Confirmation text must be DELETE' });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const buildWarEntryIds = await BuildWarsEntry.find({ user: user._id }).distinct('_id');
    await BuildWarsVote.deleteMany({
      $or: [{ voter: user._id }, { entry: { $in: buildWarEntryIds } }],
    });
    await BuildWarsEntry.deleteMany({ user: user._id });

    await Promise.all([
      Alert.deleteMany({ user: user._id }),
      ProjectAlert.deleteMany({ user: user._id }),
      SavvyPoint.deleteMany({ user: user._id }),
      User.updateMany(
        { followers: user._id },
        { $pull: { followers: user._id } }
      ),
      User.updateMany(
        { following: user._id },
        { $pull: { following: user._id } }
      ),
    ]);

    await User.deleteOne({ _id: user._id });

    return res.json({ ok: true, message: 'Account deleted successfully' });
  } catch (error) {
    console.error('Delete account error:', error);
    return res.status(500).json({ message: 'Server error' });
  }
});

// Compare weekly Savvy / wins between the authenticated user and another user.
router.get('/:id/weekly-compare', auth, async (req, res) => {
  try {
    const me = await User.findById(req.user.id)
      .select('username weeklyStats')
      .lean();
    const them = await User.findById(req.params.id)
      .select('username weeklyStats')
      .lean();

    if (!me || !them) {
      return res.status(404).json({ message: 'User not found' });
    }

    const weekKey = User.isoWeekKey();
    const normalize = (stats) => {
      if (!stats || stats.weekKey !== weekKey) {
        return { weekKey, savvyEarned: 0, winsCount: 0, bestMovesFollowed: 0 };
      }
      return {
        weekKey: stats.weekKey,
        savvyEarned: stats.savvyEarned || 0,
        winsCount: stats.winsCount || 0,
        bestMovesFollowed: stats.bestMovesFollowed || 0,
      };
    };

    const meStats = normalize(me.weeklyStats);
    const themStats = normalize(them.weeklyStats);

    res.json({
      weekKey,
      me: { handle: me.username, ...meStats },
      them: { handle: them.username, ...themStats },
      delta: {
        savvyEarned: meStats.savvyEarned - themStats.savvyEarned,
        winsCount: meStats.winsCount - themStats.winsCount,
        bestMovesFollowed: meStats.bestMovesFollowed - themStats.bestMovesFollowed,
      },
    });
  } catch (error) {
    console.error('Weekly compare error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get user's eBay connection status
router.get('/:id/ebay-status', auth, async (req, res) => {
  try {
    // Check if user is accessing their own status
    if (req.user.id !== req.params.id) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const user = await User.findById(req.params.id).select('ebayAuth');
    
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Get comprehensive eBay auth status
    const ebayStatus = user.getEbayAuthStatus();
    
    res.json({
      connected: ebayStatus.isConnected,
      connectedAt: user.ebayAuth.connectedAt,
      hasValidToken: ebayStatus.hasValidToken,
      scopes: ebayStatus.scopes,
      hasBuyBrowsePermissions: ebayStatus.hasBuyBrowsePermissions,
      tokenExpiresAt: ebayStatus.tokenExpiresAt,
      lastTokenRefresh: ebayStatus.lastTokenRefresh,
      needsRefresh: ebayStatus.needsRefresh
    });
  } catch (error) {
    console.error('Get eBay status error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;

































