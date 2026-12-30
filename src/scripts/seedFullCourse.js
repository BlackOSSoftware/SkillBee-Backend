/**
 * Full-featured demo course seed: pricing with 3-part partial payment,
 * published topics/lessons, a mid-course quiz (50% progress gate),
 * an end-course quiz (completion gate) and two assignments.
 * Idempotent by course slug. Refuses production unless SEED_ALLOW_PRODUCTION=true.
 */
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { env } from '../config/env.js';
import {
  ASSIGNMENT_STATUS,
  COURSE_STATUS,
  COURSE_TYPES,
  QUIZ_STATUS,
  ROLE_SLUGS,
} from '../config/security.js';
import { Assignment } from '../models/Assignment.js';
import { Course } from '../models/Course.js';
import { CourseCategory } from '../models/CourseCategory.js';
import { CourseLesson } from '../models/CourseLesson.js';
import { CourseTopic } from '../models/CourseTopic.js';
import { Permission } from '../models/Permission.js';
import { Quiz } from '../models/Quiz.js';
import { QuizQuestion } from '../models/QuizQuestion.js';
import { Role } from '../models/Role.js';
import { User } from '../models/User.js';
import { ensureUniqueLessonSlug } from '../modules/courses/services/courseSlug.service.js';
import { ensureUniqueQuizSlug } from '../modules/quizzes/utils/slug.js';
import { ensureUniqueAssignmentSlug } from '../modules/assignments/utils/slug.js';

const COURSE_SLUG = 'full-stack-web-development-node-react';

const TOPICS = [
  {
    title: 'Module 1 — Foundations: HTML, CSS & JavaScript Essentials',
    description: 'Build a solid base in modern web fundamentals before touching frameworks.',
    lessons: [
      {
        title: 'Welcome & Course Roadmap',
        type: 'text',
        durationSeconds: 600,
        isPreview: true,
        textContent: {
          body: '<p>Welcome to the course! This module walks you through the roadmap: fundamentals first, then backend with Node.js, then React on the frontend, and finally deployment.</p><p>By the end you will build and ship a full-stack application.</p>',
          format: 'html',
        },
      },
      {
        title: 'Modern HTML & Semantic Structure',
        type: 'text',
        durationSeconds: 1500,
        textContent: {
          body: '<h3>Semantic HTML</h3><p>Use <code>&lt;header&gt;</code>, <code>&lt;main&gt;</code>, <code>&lt;section&gt;</code>, <code>&lt;article&gt;</code> and <code>&lt;footer&gt;</code> so browsers and assistive tech understand your page structure.</p><h3>Forms & Accessibility</h3><p>Every input needs a label. Use <code>aria-*</code> attributes where native semantics fall short.</p>',
          format: 'html',
        },
      },
      {
        title: 'CSS Layouts: Flexbox & Grid',
        type: 'text',
        durationSeconds: 1800,
        textContent: {
          body: '<h3>Flexbox</h3><p>One-dimensional layouts: <code>display:flex</code>, <code>justify-content</code>, <code>align-items</code>, <code>gap</code>.</p><h3>Grid</h3><p>Two-dimensional layouts: <code>grid-template-columns</code>, <code>grid-area</code>, responsive breakpoints with <code>@media</code>.</p><p>Practice building a responsive navbar and card grid.</p>',
          format: 'html',
        },
      },
    ],
  },
  {
    title: 'Module 2 — Backend Engineering with Node.js & Express',
    description: 'REST APIs, authentication, databases and production-grade backend patterns.',
    lessons: [
      {
        title: 'Node.js Runtime & npm Ecosystem',
        type: 'text',
        durationSeconds: 1200,
        textContent: {
          body: '<p>Node.js runs JavaScript on the server. Understand the event loop, non-blocking I/O, and how npm packages are structured.</p><p>Set up a project with <code>package.json</code>, scripts and environment-based config.</p>',
          format: 'html',
        },
      },
      {
        title: 'Building REST APIs with Express',
        type: 'text',
        durationSeconds: 2100,
        textContent: {
          body: '<h3>Routing & Middleware</h3><p>Express apps are chains of middleware. Learn <code>app.get/post/put/delete</code>, route params, query strings and JSON body parsing.</p><h3>Error Handling</h3><p>Central error middleware, consistent error shapes, and proper HTTP status codes.</p>',
          format: 'html',
        },
      },
      {
        title: 'Authentication & Authorization (JWT)',
        type: 'text',
        durationSeconds: 1800,
        textContent: {
          body: '<p>Hash passwords with bcrypt, issue short-lived access tokens and refresh tokens, and protect routes with middleware.</p><p>Never store secrets in code — use environment variables.</p>',
          format: 'html',
        },
      },
      {
        title: 'Database Design with MongoDB',
        type: 'text',
        durationSeconds: 1800,
        textContent: {
          body: '<p>Model your data, embed vs reference, indexes, and Mongoose schemas/validators.</p><p>Practice: users, courses and enrollments collections with proper relations.</p>',
          format: 'html',
        },
      },
    ],
  },
  {
    title: 'Module 3 — Frontend with React & Deployment',
    description: 'Component architecture, state management, API integration and shipping to production.',
    lessons: [
      {
        title: 'React Fundamentals: Components & Props',
        type: 'text',
        durationSeconds: 1800,
        textContent: {
          body: '<p>JSX, components, props, composition and lists with keys. Build small reusable UI pieces.</p>',
          format: 'html',
        },
      },
      {
        title: 'State, Hooks & Data Fetching',
        type: 'text',
        durationSeconds: 2100,
        textContent: {
          body: '<p><code>useState</code>, <code>useEffect</code>, custom hooks, and fetching from your Express API with loading/error states.</p>',
          format: 'html',
        },
      },
      {
        title: 'Routing, Forms & Deployment',
        type: 'text',
        durationSeconds: 1800,
        textContent: {
          body: '<p>Client-side routing, controlled forms with validation, then build for production and deploy frontend + backend.</p>',
          format: 'html',
        },
      },
    ],
  },
];

const MC = (questionText, options, correctOptionIds, marks = 2, explanation = '') => ({
  questionText,
  questionType: 'multiple_choice',
  marks,
  options: options.map((text, i) => ({ id: `o${i + 1}`, text, sortOrder: i })),
  correctOptionIds,
  explanation,
});

const QUIZZES = [
  {
    slug: 'mid-course-checkpoint-quiz',
    title: 'Mid-Course Checkpoint Quiz',
    description: 'Test your understanding of Modules 1 & 2. Unlocks after 50% course progress.',
    attemptGate: { mode: 'progress_percentage', progressPercentage: 50 },
    questions: [
      MC('Which HTTP method is typically used to create a new resource?', ['GET', 'POST', 'DELETE', 'HEAD'], ['o2'], 2, 'POST creates resources; GET reads, DELETE removes.'),
      MC('In CSS Grid, which property defines the columns?', ['grid-gap', 'grid-template-columns', 'flex-direction', 'grid-auto-flow'], ['o2'], 2),
      MC('What does JWT stand for?', ['Java Web Token', 'JSON Web Token', 'JavaScript Web Token', 'Joint Web Token'], ['o2'], 2),
      MC('Which Node.js module is used to hash passwords securely?', ['crypto-js', 'bcrypt', 'md5', 'sha1'], ['o2'], 2, 'bcrypt is designed for password hashing.'),
      MC('A MongoDB index primarily improves:', ['data encryption', 'query performance', 'storage cost', 'network speed'], ['o2'], 2),
    ],
  },
  {
    slug: 'final-exam-full-stack',
    title: 'Final Exam — Full Stack Development',
    description: 'Comprehensive assessment across all modules. Unlocks after course completion.',
    attemptGate: { mode: 'course_completion' },
    questions: [
      MC('Which React hook manages component state?', ['useEffect', 'useState', 'useMemo', 'useRef'], ['o2'], 2),
      MC('What is the purpose of middleware in Express?', ['Serve static files only', 'Process requests in a pipeline', 'Compile TypeScript', 'Manage databases'], ['o2'], 2),
      MC('Semantic HTML helps primarily with:', ['faster rendering', 'accessibility & SEO', 'smaller bundle size', 'type safety'], ['o2'], 2),
      MC('Where should secrets like API keys be stored?', ['In source code', 'In environment variables', 'In the database publicly', 'In README'], ['o2'], 2),
      MC('REST APIs should be:', ['stateful sessions only', 'stateless and resource-oriented', 'XML-only', 'synchronous only'], ['o2'], 2),
      MC('useEffect runs:', ['before every render', 'after render / on dependency change', 'only on server', 'never in browser'], ['o2'], 2),
    ],
  },
];

const ASSIGNMENTS = [
  {
    slug: 'assignment-1-responsive-landing-page',
    title: 'Assignment 1 — Responsive Landing Page',
    instructions:
      'Build a responsive landing page for a fictional product using semantic HTML and CSS (Flexbox/Grid). Submit a ZIP of your project or a PDF describing your approach with screenshots. Must include a navbar, hero section and footer that work on mobile and desktop.',
    maximumMarks: 20,
    topicIndex: 0,
    lessonIndex: 2,
  },
  {
    slug: 'assignment-2-full-stack-mini-app',
    title: 'Assignment 2 — Full-Stack Mini App',
    instructions:
      'Create a small full-stack app: an Express REST API (with JWT auth and MongoDB) plus a React frontend that consumes it. Submit source code as ZIP plus a short PDF with setup instructions and screenshots of the working app.',
    maximumMarks: 40,
    topicIndex: 2,
    lessonIndex: 2,
  },
];

async function main() {
  if (env.NODE_ENV === 'production' && process.env.SEED_ALLOW_PRODUCTION !== 'true') {
    console.error('Refusing to seed in production. Set SEED_ALLOW_PRODUCTION=true to override.');
    process.exit(1);
  }

  await connectDatabase();
  await Permission.ensureDefaults();
  await Role.ensureDefaults();

  // Category
  let category = await CourseCategory.findOne({ slug: 'web-development' });
  if (!category) {
    category = await CourseCategory.create({
      name: 'Web Development',
      slug: 'web-development',
      description: 'Frontend, backend and full-stack web engineering courses',
      status: 'active',
    });
    console.log('Created category: Web Development');
  }

  // Instructor
  let instructor = await User.findOne({ email: 'instructor.demo@skillbee.local', deletedAt: null });
  if (!instructor) {
    const role = await Role.findBySlug(ROLE_SLUGS.INSTRUCTOR);
    instructor = new User({
      firstName: 'Demo',
      lastName: 'Instructor',
      email: 'instructor.demo@skillbee.local',
      roleId: role._id,
      status: 'active',
      emailVerified: true,
    });
    await instructor.setPassword(process.env.SEED_DEMO_PASSWORD || 'DemoInstructor123');
    await instructor.save();
    console.log('Created instructor: instructor.demo@skillbee.local');
  }

  // Admin/owner for createdBy
  let admin = await User.findOne({ email: 'admin@skillbee.local', deletedAt: null });
  if (!admin) admin = await User.findOne({ deletedAt: null }).sort({ createdAt: 1 });

  // Course
  let course = await Course.findOne({ slug: COURSE_SLUG, deletedAt: null });
  if (course) {
    console.log(`Course already exists: ${course.slug} (${course._id})`);
  } else {
    course = await Course.create({
      title: 'Full-Stack Web Development with Node.js & React',
      slug: COURSE_SLUG,
      shortDescription:
        'Go from HTML/CSS basics to shipping a complete MERN-style application — backend APIs, auth, databases and React frontend.',
      description:
        '<p><strong>Full-Stack Web Development with Node.js &amp; React</strong> is a hands-on program that takes you from web fundamentals to deploying a complete application.</p>' +
        '<h3>What you will learn</h3><ul>' +
        '<li>Semantic HTML, modern CSS (Flexbox &amp; Grid) and JavaScript essentials</li>' +
        '<li>Backend engineering with Node.js and Express — REST APIs, middleware, error handling</li>' +
        '<li>Authentication with JWT and password hashing</li>' +
        '<li>Data modeling with MongoDB and Mongoose</li>' +
        '<li>React components, hooks, state and API integration</li>' +
        '<li>Routing, forms, production builds and deployment</li></ul>' +
        '<h3>Course structure</h3><p>Three modules, ten lessons, two checkpoint assessments and two graded assignments. Pay in 3 easy installments — each payment unlocks the next third of the course.</p>',
      thumbnail: {
        publicId: 'skillbee/courses/full-stack-node-react',
        secureUrl:
          'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/skillbee/courses/full-stack-node-react.jpg',
        width: 1280,
        height: 720,
        format: 'jpg',
        bytes: 180000,
      },
      gallery: [
        {
          publicId: 'skillbee/courses/full-stack-node-react-g1',
          secureUrl:
            'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/skillbee/courses/full-stack-node-react-g1.jpg',
          width: 1280,
          height: 720,
          format: 'jpg',
          bytes: 150000,
        },
      ],
      categoryIds: [category._id],
      instructorIds: [instructor._id],
      level: 'beginner',
      language: 'en',
      courseType: COURSE_TYPES.PRE_RECORDED,
      durationValue: 12,
      durationUnit: 'hours',
      status: COURSE_STATUS.PUBLISHED,
      publishedAt: new Date(),
      isFeatured: true,
      learningObjectives: [
        { title: 'Build responsive UIs', description: 'Semantic HTML and modern CSS layouts' },
        { title: 'Design REST APIs', description: 'Express routes, middleware and validation' },
        { title: 'Secure auth flows', description: 'JWT access/refresh tokens and bcrypt hashing' },
        { title: 'Model data in MongoDB', description: 'Schemas, relations and indexes' },
        { title: 'Ship React apps', description: 'Components, hooks, routing and deployment' },
      ],
      requirements: ['Basic computer skills', 'No prior coding experience needed', 'Curiosity and practice time'],
      targetAudience: ['Career switchers', 'Self-taught developers', 'Students targeting web roles'],
      faqs: [
        { question: 'Do I need prior experience?', answer: 'No — the course starts from web fundamentals.' },
        { question: 'Can I pay in installments?', answer: 'Yes — ₹13,000 can be paid in 3 equal parts of ₹4,333. Each payment unlocks the next third of the content.' },
        { question: 'Is there a certificate?', answer: 'Yes, on successful course completion.' },
      ],
      tags: ['web-development', 'nodejs', 'react', 'full-stack', 'javascript'],
      certificate: { enabled: true, minimumCompletionPercentage: 80, autoIssue: false },
      pricing: {
        type: 'paid',
        regularPrice: 13000,
        salePrice: 13000,
        currency: 'INR',
        isPurchasable: true,
        partialPayment: { enabled: true, installments: 3 },
      },
      seo: {
        metaTitle: 'Full-Stack Web Development with Node.js & React | SkillBee',
        metaDescription:
          'Learn full-stack web development — HTML, CSS, JavaScript, Node.js, Express, MongoDB and React. Pay in 3 installments.',
        focusKeyword: 'full stack web development course',
      },
      createdBy: admin?._id || instructor._id,
      updatedBy: admin?._id || instructor._id,
      legacy: { sourcePlatform: 'native' },
    });
    console.log(`Created course: ${course.title} (${course._id})`);
  }

  // Topics + lessons (idempotent)
  const existingTopics = await CourseTopic.countDocuments({ courseId: course._id, deletedAt: null });
  const topicDocs = [];
  if (existingTopics > 0) {
    console.log(`Topics already exist (${existingTopics}) — skipping curriculum seed.`);
    const found = await CourseTopic.find({ courseId: course._id, deletedAt: null }).sort({ sortOrder: 1 });
    for (const t of found) topicDocs.push(t);
  } else {
    for (let ti = 0; ti < TOPICS.length; ti += 1) {
      const topicDef = TOPICS[ti];
      const topic = await CourseTopic.create({
        courseId: course._id,
        title: topicDef.title,
        description: topicDef.description,
        sortOrder: ti,
        availabilityType: 'immediate',
        status: 'published',
        isRequired: true,
        createdBy: instructor._id,
        updatedBy: instructor._id,
      });
      topicDocs.push(topic);

      for (let li = 0; li < topicDef.lessons.length; li += 1) {
        const lessonDef = topicDef.lessons[li];
        const slug = await ensureUniqueLessonSlug(course._id, lessonDef.title);
        await CourseLesson.create({
          courseId: course._id,
          topicId: topic._id,
          title: lessonDef.title,
          slug,
          description: '',
          type: lessonDef.type,
          content: { textContent: lessonDef.textContent || { body: '', format: 'html' } },
          durationSeconds: lessonDef.durationSeconds || 0,
          isPreview: Boolean(lessonDef.isPreview),
          isRequired: true,
          sortOrder: li,
          status: 'published',
          createdBy: instructor._id,
          updatedBy: instructor._id,
        });
      }
      console.log(`  Topic: ${topic.title} (${topicDef.lessons.length} lessons)`);
    }
  }

  // Quizzes (idempotent by slug)
  for (const qz of QUIZZES) {
    let quiz = await Quiz.findOne({ courseId: course._id, slug: qz.slug, deletedAt: null });
    if (!quiz) {
      const slug = await ensureUniqueQuizSlug(Quiz, course._id, qz.slug);
      quiz = await Quiz.create({
        title: qz.title,
        slug,
        description: qz.description,
        instructions: 'Answer all questions carefully. You have limited attempts.',
        courseId: course._id,
        timeLimitSeconds: 1800,
        passingPercentage: 60,
        maximumAttempts: 2,
        randomizeQuestions: false,
        randomizeAnswers: false,
        showResults: 'after_submission',
        showCorrectAnswers: true,
        showExplanation: true,
        allowResume: true,
        allowBackNavigation: true,
        attemptGate: qz.attemptGate,
        status: QUIZ_STATUS.PUBLISHED,
        publishedAt: new Date(),
        createdBy: admin?._id || instructor._id,
        updatedBy: admin?._id || instructor._id,
      });
      let total = 0;
      for (let i = 0; i < qz.questions.length; i += 1) {
        const q = qz.questions[i];
        await QuizQuestion.create({
          quizId: quiz._id,
          questionText: q.questionText,
          questionType: q.questionType,
          marks: q.marks,
          options: q.options,
          correctOptionIds: q.correctOptionIds,
          explanation: q.explanation || '',
          difficulty: 'medium',
          sortOrder: i,
          status: 'active',
          createdBy: admin?._id || instructor._id,
          updatedBy: admin?._id || instructor._id,
        });
        total += q.marks;
      }
      await Quiz.updateOne({ _id: quiz._id }, { $set: { totalMarks: total } });
      console.log(`  Quiz: ${quiz.title} (${qz.questions.length} questions, gate=${qz.attemptGate.mode}${qz.attemptGate.progressPercentage ? `@${qz.attemptGate.progressPercentage}%` : ''})`);
    } else {
      console.log(`  Quiz exists: ${quiz.title}`);
    }
  }

  // Assignments (idempotent by slug)
  for (const a of ASSIGNMENTS) {
    let assignment = await Assignment.findOne({ courseId: course._id, slug: a.slug, deletedAt: null });
    if (!assignment) {
      const slug = await ensureUniqueAssignmentSlug(Assignment, course._id, a.slug);
      const topic = topicDocs[a.topicIndex] || null;
      let lesson = null;
      if (topic) {
        const lessons = await CourseLesson.find({ topicId: topic._id, deletedAt: null }).sort({ sortOrder: 1 });
        lesson = lessons[a.lessonIndex || 0] || lessons[0] || null;
      }
      assignment = await Assignment.create({
        title: a.title,
        slug,
        instructions: a.instructions,
        courseId: course._id,
        topicId: topic?._id || null,
        lessonId: lesson?._id || null,
        dueDate: new Date(Date.now() + 30 * 86400000),
        maximumMarks: a.maximumMarks,
        allowedFileTypes: ['.pdf', '.doc', '.docx', '.txt', '.zip'],
        maximumFileSizeBytes: 10 * 1024 * 1024,
        submissionType: 'file_upload',
        allowLateSubmission: true,
        allowResubmission: true,
        maxSubmissions: 3,
        status: ASSIGNMENT_STATUS.PUBLISHED,
        publishedAt: new Date(),
        createdBy: admin?._id || instructor._id,
        updatedBy: admin?._id || instructor._id,
      });
      console.log(`  Assignment: ${assignment.title} (${assignment.maximumMarks} marks)`);
    } else {
      console.log(`  Assignment exists: ${assignment.title}`);
    }
  }

  console.log('\nDone. Course summary:');
  console.log(`  Title: ${course.title}`);
  console.log(`  Slug: ${course.slug}`);
  console.log(`  Price: ₹${course.pricing?.salePrice ?? course.pricing?.regularPrice} (${course.pricing?.partialPayment?.installments || 1} installments)`);
  console.log(`  Status: ${course.status} | Type: ${course.effectiveCourseType()}`);

  await disconnectDatabase();
}

main().catch(async (err) => {
  console.error(err);
  try {
    await disconnectDatabase();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
