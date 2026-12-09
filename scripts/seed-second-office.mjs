import 'dotenv/config';
import mongoose from 'mongoose';

await mongoose.connect(process.env.MONGODB_URI);
const db = mongoose.connection.db;
const r = await db.collection('sitesettings').updateOne(
  { key: 'default' },
  {
    $set: {
      'contact.secondOffice': {
        name: 'Hyderabad Office',
        address: '5-46/1 Chanda Nagar, Near Ligampally',
        city: 'Hyderabad',
        state: 'Telangana',
        country: 'India',
        postalCode: '500050',
      },
    },
  }
);
console.log('matched:', r.matchedCount, 'modified:', r.modifiedCount);
await mongoose.disconnect();
