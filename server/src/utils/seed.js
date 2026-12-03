import bcrypt from 'bcrypt';
import { connectDB, disconnectDB } from '../config/db.js';
import { env } from '../config/env.js';
import { Bookmark } from '../models/Bookmark.js';
import { Message } from '../models/Message.js';
import { Resource } from '../models/Resource.js';
import { Room } from '../models/Room.js';
import { User } from '../models/User.js';
import { Vote } from '../models/Vote.js';

async function upsertUser({ name, email, password }) {
  let user = await User.findOne({ email });
  if (!user) {
    const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
    user = await User.create({ name, email, passwordHash });
  }
  return user;
}

async function seed() {
  await connectDB(env.MONGODB_URI);
  console.log('Connected to MongoDB for seeding...');

  const alice = await upsertUser({
    name: 'Alice Chen',
    email: 'alice@studyhub.dev',
    password: 'Password123!',
  });
  const bob = await upsertUser({
    name: 'Bob Patel',
    email: 'bob@studyhub.dev',
    password: 'Password123!',
  });

  let linearRoom = await Room.findOne({ name: 'Linear Algebra' });
  if (!linearRoom) {
    linearRoom = await Room.create({
      name: 'Linear Algebra',
      subject: 'Mathematics',
      description: 'Eigenvalues, orthogonality, SVD, and exam prep.',
      isPrivate: false,
      allowMemberTimerControl: true,
      owner: alice._id,
      members: [
        { user: alice._id, role: 'owner' },
        { user: bob._id, role: 'member' },
      ],
    });
  }

  const dsaRoom = await Room.findOne({ name: 'DSA Study Group' });
  if (!dsaRoom) {
    await Room.create({
      name: 'DSA Study Group',
      subject: 'Computer Science',
      description: 'Graphs, dynamic programming, and weekly problem sets.',
      isPrivate: false,
      allowMemberTimerControl: false,
      owner: bob._id,
      members: [
        { user: bob._id, role: 'owner' },
        { user: alice._id, role: 'moderator' },
      ],
    });
  }

  const existingResources = await Resource.countDocuments({ room: linearRoom._id });
  if (existingResources === 0) {
    const note = await Resource.create({
      room: linearRoom._id,
      author: alice._id,
      type: 'note',
      title: 'Eigenvalues & Diagonalization Summary',
      body: 'A square matrix A is diagonalizable if it has n linearly independent eigenvectors. Solve det(A - lambda*I) = 0 for eigenvalues.',
      tags: ['eigenvalues', 'exam', 'linear'],
      voteCount: 1,
    });

    await Resource.create({
      room: linearRoom._id,
      author: bob._id,
      type: 'link',
      title: '3Blue1Brown: Essence of Linear Algebra',
      url: 'https://www.3blue1brown.com/topics/linear-algebra',
      body: 'Visual intuition for determinants, basis, and eigenvectors.',
      tags: ['video', 'intuition'],
    });

    await Vote.updateOne(
      { resource: note._id, user: bob._id },
      { $setOnInsert: { resource: note._id, user: bob._id, value: 1 } },
      { upsert: true }
    );

    await Bookmark.updateOne(
      { user: bob._id, resource: note._id },
      { $setOnInsert: { user: bob._id, resource: note._id } },
      { upsert: true }
    );

    await Message.create({
      room: linearRoom._id,
      sender: alice._id,
      content: 'Welcome to Linear Algebra! Check the pinned eigenvalues summary.',
    });
  }

  console.log('Seed complete:');
  console.log('  Demo user 1: alice@studyhub.dev / Password123!');
  console.log('  Demo user 2: bob@studyhub.dev / Password123!');
  await disconnectDB();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
