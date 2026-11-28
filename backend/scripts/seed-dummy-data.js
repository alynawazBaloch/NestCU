/**
 * seed-dummy-data.js
 * Adds 3 dummy rides, 3 dummy hostels, 3 dummy books, and 3 dummy tech items
 * to the NestCU development database.
 */

const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
} catch (e) {}

require('dotenv').config();
const mongoose = require('mongoose');

const User = require('../src/models/User');
const Ride = require('../src/models/Ride');
const Hostel = require('../src/models/Hostel');
const Book = require('../src/models/Book');
const TechItem = require('../src/models/TechItem');

async function seed() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('FATAL: MONGODB_URI missing.');
    process.exit(1);
  }

  console.log('Connecting to database...');
  await mongoose.connect(uri);
  console.log(`Connected to: ${mongoose.connection.name}`);

  // Fetch verified active users to act as sellers / drivers / owners
  const users = await User.find({ status: 'active' }).limit(5);
  if (!users || users.length === 0) {
    console.error('No users found in database to associate dummy listings with.');
    await mongoose.disconnect();
    process.exit(1);
  }

  const userA = users[0]._id;
  const userB = users[1] ? users[1]._id : users[0]._id;
  const userC = users[2] ? users[2]._id : users[0]._id;

  console.log(`Associating dummy items with users: ${userA}, ${userB}, ${userC}`);

  // 1. DUMMY RIDES (Tomorrow & Day after tomorrow)
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(8, 0, 0, 0);

  const dayAfter = new Date();
  dayAfter.setDate(dayAfter.getDate() + 2);
  dayAfter.setHours(7, 45, 0, 0);

  const dummyRides = [
    {
      driver: userA,
      from: { name: 'Attock City Center, Fawara Chowk', coordinates: [72.3601, 33.7667] },
      to: { name: 'COMSATS University Attock Campus', coordinates: [72.3670, 33.7842] },
      date: tomorrow,
      time: '08:00 AM',
      seats: 3,
      seatsAvailable: 3,
      fare: 150,
      vehicleModel: 'Honda Civic',
      vehicleColor: 'Silver',
      plateNumber: 'ATK-7860',
      genderPreference: 'any',
      status: 'active'
    },
    {
      driver: userB,
      from: { name: 'Kamra Cantt, Gate 2', coordinates: [72.3980, 33.7485] },
      to: { name: 'COMSATS University Attock Campus', coordinates: [72.3670, 33.7842] },
      date: tomorrow,
      time: '08:30 AM',
      seats: 4,
      seatsAvailable: 2,
      fare: 120,
      vehicleModel: 'Suzuki Alto VXR',
      vehicleColor: 'White',
      plateNumber: 'ICT-3419',
      genderPreference: 'any',
      status: 'active'
    },
    {
      driver: userC,
      from: { name: 'Wah Cantt, Barrier 3', coordinates: [72.7870, 33.7715] },
      to: { name: 'COMSATS University Attock Campus', coordinates: [72.3670, 33.7842] },
      date: dayAfter,
      time: '07:45 AM',
      seats: 3,
      seatsAvailable: 2,
      fare: 250,
      vehicleModel: 'Toyota Corolla GLi',
      vehicleColor: 'Charcoal Grey',
      plateNumber: 'RWP-9021',
      genderPreference: 'any',
      status: 'active'
    }
  ];

  // 2. DUMMY HOSTELS
  const dummyHostels = [
    {
      owner: userA,
      name: 'Al-Rehman Executive Boys Hostel',
      address: 'Kamra Road, near Chungi No. 3, Attock',
      distanceFromCUI: 0.8,
      pricePerMonth: 13500,
      genderPolicy: 'male',
      amenities: ['High-Speed WiFi', 'Backup Generator / UPS', '3 Meals / Day (Mess)', 'Laundry Service', 'Hot Water in Geyser', 'CCTV & Security Guard'],
      photos: [
        'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1595526114035-0d45ed16cfbf?auto=format&fit=crop&w=800&q=80'
      ],
      description: 'Quiet, clean environment specifically tailored for COMSATS students. Walking distance from university, hygienic mess food, carpeted study hall, and 24/7 electricity backup.',
      contactNumber: '0301-5551234',
      status: 'approved',
      averageRating: 4.6,
      reviewsCount: 8
    },
    {
      owner: userB,
      name: 'Crown Residency Girls Hostel',
      address: 'Officers Colony, Attock City',
      distanceFromCUI: 1.4,
      pricePerMonth: 16000,
      genderPolicy: 'female',
      amenities: ['Pick & Drop Van', 'High-Speed WiFi', 'Furnished Rooms', 'Mess Included', '24/7 Security Guard', 'Air Cooler & Geyser'],
      photos: [
        'https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?auto=format&fit=crop&w=800&q=80',
        'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=800&q=80'
      ],
      description: 'Safe and secure living with verified warden and biometric attendance. Includes free morning and afternoon campus van shuttle, air-cooled rooms, and nutritious home-cooked meals.',
      contactNumber: '0333-5123456',
      status: 'approved',
      averageRating: 4.8,
      reviewsCount: 12
    },
    {
      owner: userC,
      name: 'Scholar Deluxe Boys Hostel',
      address: 'Main CUI Road, Attock',
      distanceFromCUI: 0.4,
      pricePerMonth: 12000,
      genderPolicy: 'male',
      amenities: ['5 Min Walk to CUI', 'Fiber Optic Internet', 'UPS Backup', 'Mess Service', 'Attached Bathrooms'],
      photos: [
        'https://images.unsplash.com/photo-1595526114035-0d45ed16cfbf?auto=format&fit=crop&w=800&q=80'
      ],
      description: 'Literally 400 meters from COMSATS main gate! No daily commute expense. Attached washrooms in every room, spacious wardrobes, and filtered drinking water.',
      contactNumber: '0345-9876543',
      status: 'approved',
      averageRating: 4.4,
      reviewsCount: 5
    }
  ];

  // 3. DUMMY BOOKS
  const dummyBooks = [
    {
      seller: userA,
      title: 'Operating System Concepts (10th Edition)',
      author: 'Abraham Silberschatz, Peter B. Galvin, Greg Gagne',
      courseCode: 'CSC-312',
      semester: '4th Semester',
      condition: 'Like New',
      price: 850,
      exchangeOnly: false,
      coverPhoto: 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&w=600&q=80',
      description: 'Original Wiley student edition print. Crisp pages, no highlights or pen marks. Essential for OS midterm and terminal exam prep.',
      status: 'available'
    },
    {
      seller: userB,
      title: 'Introduction to Algorithms (CLRS 3rd Edition)',
      author: 'Thomas H. Cormen, Charles E. Leiserson, Ronald L. Rivest, Clifford Stein',
      courseCode: 'CSC-211',
      semester: '3rd Semester',
      condition: 'Good',
      price: 1200,
      exchangeOnly: false,
      coverPhoto: 'https://images.unsplash.com/photo-1532012164546-f432f2e3edd3?auto=format&fit=crop&w=600&q=80',
      description: 'Hardcover edition for Design & Analysis of Algorithms. Covers sorting, dynamic programming, and graph algorithms. Very well maintained.',
      status: 'available'
    },
    {
      seller: userC,
      title: 'Discrete Mathematics and Its Applications (7th Edition)',
      author: 'Kenneth H. Rosen',
      courseCode: 'MTH-104',
      semester: '2nd Semester',
      condition: 'Like New',
      price: 650,
      exchangeOnly: false,
      coverPhoto: 'https://images.unsplash.com/photo-1589829085413-56de8ae18c73?auto=format&fit=crop&w=600&q=80',
      description: 'Complete textbook with all solved practice exercises for Discrete Structures. Perfect for computing students.',
      status: 'available'
    }
  ];

  // 4. DUMMY TECH ITEMS
  const dummyTech = [
    {
      seller: userA,
      name: 'Casio FX-991EX ClassWiz Scientific Calculator',
      category: 'Calculator',
      condition: 'Excellent',
      price: 3800,
      photos: [
        'https://images.unsplash.com/photo-1594980596870-8aa52a78d8cd?auto=format&fit=crop&w=600&q=80'
      ],
      description: 'Original natural textbook display calculator. Supports matrix, vector, integration, and equation solving. Allowed in all CUI exams.',
      specs: {
        brand: 'Casio',
        model: 'FX-991EX ClassWiz'
      },
      status: 'available'
    },
    {
      seller: userB,
      name: 'Dell Latitude 7490 Core i7 (16GB RAM / 512GB SSD)',
      category: 'Laptop',
      condition: 'Good',
      price: 46000,
      photos: [
        'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=600&q=80'
      ],
      description: 'Business class lightweight laptop. Excellent for Flutter, Android Studio, and Web development. Backlit keyboard, full HD screen, 4+ hour battery backup.',
      specs: {
        brand: 'Dell',
        processor: 'Intel Core i7-8650U',
        ram: 16,
        storage: '512GB NVMe SSD',
        screenSize: '14.0 inch FHD',
        batteryHealth: 86,
        yearOfPurchase: 2021
      },
      workingConditionChecklist: {
        bootsProperly: true,
        batteryHoldsCharge: true,
        screenHealthy: true,
        keyboardFunctional: true,
        portsWorking: true
      },
      status: 'available'
    },
    {
      seller: userC,
      name: 'Apple iPad 9th Gen 64GB WiFi with Apple Pencil',
      category: 'Tablet',
      condition: 'Excellent',
      price: 68000,
      photos: [
        'https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?auto=format&fit=crop&w=600&q=80'
      ],
      description: 'Space Grey with original box and authentic Apple Pencil. Matte paper-like screen protector applied for taking neat lecture notes in GoodNotes.',
      specs: {
        brand: 'Apple',
        model: 'iPad 9th Generation',
        storage: '64GB',
        hasStylus: true
      },
      workingConditionChecklist: {
        bootsProperly: true,
        batteryHoldsCharge: true,
        screenHealthy: true,
        keyboardFunctional: true,
        portsWorking: true
      },
      status: 'available'
    }
  ];

  console.log('Inserting dummy rides...');
  const rides = await Ride.insertMany(dummyRides);
  console.log(`Inserted ${rides.length} rides.`);

  console.log('Inserting dummy hostels...');
  const hostels = await Hostel.insertMany(dummyHostels);
  console.log(`Inserted ${hostels.length} hostels.`);

  console.log('Inserting dummy books...');
  const books = await Book.insertMany(dummyBooks);
  console.log(`Inserted ${books.length} books.`);

  console.log('Inserting dummy tech items...');
  const tech = await TechItem.insertMany(dummyTech);
  console.log(`Inserted ${tech.length} tech items.`);

  console.log('\n✅ Successfully seeded 3 rides, 3 hostels, 3 books, and 3 tech items into database!');
  await mongoose.disconnect();
}

seed().catch(err => {
  console.error('Seed error:', err);
  process.exit(1);
});

