require('dotenv').config();
const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
} catch (e) {}

const mongoose = require('mongoose');

const cleanupDuplicates = async () => {
  const MONGODB_URI = process.env.MONGODB_URI;

  if (!MONGODB_URI) {
    console.error('FATAL: MONGODB_URI is not set in environment.');
    process.exit(1);
  }

  try {
    console.log('Connecting to MongoDB Atlas...');
    await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
    console.log(`Connected to MongoDB Atlas successfully: host=${mongoose.connection.host}, database=${mongoose.connection.name}`);
  } catch (err) {
    console.error('FATAL: Could not connect to MongoDB Atlas:', err.message);
    process.exit(1);
  }

  try {
    const db = mongoose.connection.db;
    const usersCollection = db.collection('users');

    console.log('\n--- Step 1: Scanning for duplicate emails in users collection ---');
    
    // Aggregation pipeline to find duplicate emails (case-insensitive by grouping lowercase email)
    const duplicates = await usersCollection.aggregate([
      {
        $project: {
          email: 1,
          normalizedEmail: { $toLower: { $trim: { input: '$email' } } },
          createdAt: 1,
          verified: 1,
          name: 1
        }
      },
      {
        $group: {
          _id: '$normalizedEmail',
          count: { $sum: 1 },
          docs: {
            $push: {
              _id: '$_id',
              email: '$email',
              createdAt: '$createdAt',
              verified: '$verified',
              name: '$name'
            }
          }
        }
      },
      {
        $match: {
          count: { $gt: 1 }
        }
      }
    ]).toArray();

    console.log(`Found ${duplicates.length} email(s) with duplicate user records.`);

    let totalDeleted = 0;

    for (const group of duplicates) {
      const email = group._id;
      console.log(`\nProcessing duplicate group for email: "${email}" (${group.count} records)`);

      // Sort docs by createdAt descending (newest first). If createdAt is missing, use _id timestamp
      const sortedDocs = group.docs.sort((a, b) => {
        const timeA = a.createdAt ? new Date(a.createdAt).getTime() : a._id.getTimestamp().getTime();
        const timeB = b.createdAt ? new Date(b.createdAt).getTime() : b._id.getTimestamp().getTime();
        return timeB - timeA;
      });

      const keepDoc = sortedDocs[0];
      const deleteDocs = sortedDocs.slice(1);

      console.log(`  -> Keeping most recent document: ID ${keepDoc._id}, Name: "${keepDoc.name}", Verified: ${keepDoc.verified}`);

      for (const doc of deleteDocs) {
        console.log(`  -> Deleting older duplicate document: ID ${doc._id}, Name: "${doc.name}", Verified: ${doc.verified}`);
        await usersCollection.deleteOne({ _id: doc._id });
        totalDeleted++;
      }

      // Also ensure the retained document's email is normalized (lowercase and trimmed)
      await usersCollection.updateOne(
        { _id: keepDoc._id },
        { $set: { email: email } }
      );
    }

    console.log(`\nTotal duplicate user documents removed: ${totalDeleted}`);

    console.log('\n--- Step 2: Ensuring unique index on email in users collection ---');
    // Drop existing non-unique or legacy email index if needed, then create unique index
    try {
      const indexes = await usersCollection.indexes();
      console.log('Current indexes on users collection:', indexes.map(idx => idx.name));
      
      const indexResult = await usersCollection.createIndex(
        { email: 1 }, 
        { unique: true, background: false }
      );
      console.log(`Unique index on { email: 1 } created/confirmed successfully: "${indexResult}"`);
    } catch (idxErr) {
      console.error('Error creating unique index on email:', idxErr.message);
      throw idxErr;
    }

    console.log('\nDuplicate cleanup and index verification completed successfully!\n');
  } catch (err) {
    console.error('Error during duplicate cleanup:', err);
  } finally {
    await mongoose.disconnect();
    console.log('Disconnected from MongoDB.');
  }
};

cleanupDuplicates();
