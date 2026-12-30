import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { AppVariables, Env } from './env';
import { authRoutes } from './routes/auth';
import { projectRoutes } from './routes/projects';
import { assetRoutes } from './routes/assets';

export { ProjectRoom } from './durable/ProjectRoom';

const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();

app.use(
  '*',
  cors({
    origin: '*',
    allowHeaders: ['Content-Type', 'Authorization'],
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  })
);

app.get('/', (c) =>
  c.json({
    service: 'story-studio-api',
    status: 'ok',
    features: ['auth-jwt-pbkdf2', 'd1-sqlite', 'r2-storage', 'durable-objects-realtime', 'rbac'],
  })
);

app.route('/api/auth', authRoutes);
app.route('/api/projects', projectRoutes);
app.route('/api/assets', assetRoutes);

app.notFound((c) => c.json({ error: 'المسار غير موجود' }, 404));

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: 'حدث خطأ داخلي في الخادم' }, 500);
});

export default app;
