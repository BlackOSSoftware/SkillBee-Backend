import { v2 as cloudinary } from 'cloudinary';
import { readdirSync } from 'fs';
import path from 'path';

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

const ROOT = 'D:/BlackOS/Skillbee/website/public/services';
const files = [];
for (const f of readdirSync(path.join(ROOT, 'detail'))) {
  files.push({ abs: path.join(ROOT, 'detail', f), folder: 'skillbee/services/detail', name: f });
}
files.push({ abs: path.join(ROOT, 'hero-visual.jpg'), folder: 'skillbee/services', name: 'hero-visual.jpg' });

const map = {};
for (const { abs, folder, name } of files) {
  const publicId = name.replace(/\.[^.]+$/, '');
  const res = await new Promise((resolve, reject) => {
    cloudinary.uploader.upload(abs, { folder, public_id: publicId, overwrite: true, resource_type: 'image' }, (e, r) => (e ? reject(e) : resolve(r)));
  });
  map[name] = res.secure_url;
  console.log(`${name} -> ${res.secure_url}`);
}
console.log('\nJSON:' + JSON.stringify(map, null, 2));
