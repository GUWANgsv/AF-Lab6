const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const { engine } = require('express-handlebars');

const app = express();
const port = 3000;
const JWT_SECRET = 'lab5-super-secret-key';

app.use(express.urlencoded({ extended: true }));
app.use(express.json());

app.engine('handlebars', engine({ defaultLayout: false }));
app.set('view engine', 'handlebars');
app.set('views', path.join(__dirname, 'views'));

const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(uploadsDir));

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadsDir),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname || '');
      cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
    }
  })
});

let users = [
  {
    id: 1,
    username: 'admin',
    passwordHash: bcrypt.hashSync('admin123', 10)
  }
];

let posts = [
  {
    id: 1,
    authorId: 1,
    author: 'admin',
    content: 'Welcome to the social platform!',
    imageUrl: null,
    createdAt: new Date().toISOString()
  }
];

function getNextId(items) {
  return items.length ? Math.max(...items.map(item => item.id)) + 1 : 1;
}

function createToken(user) {
  return jwt.sign(
    { id: user.id, username: user.username },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
}

function authenticate(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7)
    : null;

  if (!token) {
    return res.status(401).json({ message: 'Missing Bearer token' });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload;
    next();
  } catch (error) {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
}

app.get('/', (req, res) => {
  res.send('Social Media API is running. Try /api/posts or /posts');
});

app.get('/posts', (req, res) => {
  const ordered = [...posts].sort((a, b) => b.id - a.id);
  res.render('posts', { posts: ordered });
});

app.post('/api/auth/register', (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ message: 'username and password are required' });
  }

  const existingUser = users.find(user => user.username === username);
  if (existingUser) {
    return res.status(409).json({ message: 'Username already exists' });
  }

  const newUser = {
    id: getNextId(users),
    username,
    passwordHash: bcrypt.hashSync(password, 10)
  };
  users.push(newUser);

  const token = createToken(newUser);
  return res.status(201).json({
    message: 'User registered successfully',
    token
  });
});

app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body;
  const user = users.find(u => u.username === username);

  if (!user || !bcrypt.compareSync(password || '', user.passwordHash)) {
    return res.status(401).json({ message: 'Invalid credentials' });
  }

  const token = createToken(user);
  return res.json({ message: 'Login successful', token });
});

app.get('/api/posts', (req, res) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 5, 1), 50);

  const ordered = [...posts].sort((a, b) => b.id - a.id);
  const start = (page - 1) * limit;
  const items = ordered.slice(start, start + limit);

  return res.json({
    page,
    limit,
    totalPosts: ordered.length,
    totalPages: Math.ceil(ordered.length / limit),
    data: items
  });
});

app.get('/api/posts/:id', (req, res) => {
  const id = Number(req.params.id);
  const post = posts.find(item => item.id === id);

  if (!post) {
    return res.status(404).json({ message: 'Post not found' });
  }

  return res.json(post);
});

app.post('/api/posts', authenticate, upload.single('image'), (req, res) => {
  const { content } = req.body;

  if (!content) {
    return res.status(400).json({ message: 'Post content is required' });
  }

  const newPost = {
    id: getNextId(posts),
    authorId: req.user.id,
    author: req.user.username,
    content,
    imageUrl: req.file ? `/uploads/${req.file.filename}` : null,
    createdAt: new Date().toISOString()
  };

  posts.push(newPost);
  return res.status(201).json(newPost);
});

app.put('/api/posts/:id', authenticate, upload.single('image'), (req, res) => {
  const id = Number(req.params.id);
  const { content } = req.body;
  const post = posts.find(item => item.id === id);

  if (!post) {
    return res.status(404).json({ message: 'Post not found' });
  }

  if (post.authorId !== req.user.id) {
    return res.status(403).json({ message: 'You can update only your own posts' });
  }

  if (typeof content === 'string' && content.trim() !== '') {
    post.content = content;
  }

  if (req.file) {
    post.imageUrl = `/uploads/${req.file.filename}`;
  }

  return res.json(post);
});

app.delete('/api/posts/:id', authenticate, (req, res) => {
  const id = Number(req.params.id);
  const post = posts.find(item => item.id === id);

  if (!post) {
    return res.status(404).json({ message: 'Post not found' });
  }

  if (post.authorId !== req.user.id) {
    return res.status(403).json({ message: 'You can delete only your own posts' });
  }

  posts = posts.filter(item => item.id !== id);
  return res.json({ message: `Post with id ${id} has been deleted` });
});

app.listen(port, () => {
  console.log(`Social Media API listening at http://localhost:${port}`);
});