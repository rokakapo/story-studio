import { createMiddleware } from 'hono/factory';
import { AppVariables, Env } from '../env';
import { verifyJwt } from '../lib/crypto';

export const requireAuth = createMiddleware<{
  Bindings: Env;
  Variables: AppVariables;
}>(async (c, next) => {
  const header = c.req.header('Authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) {
    return c.json({ error: 'يرجى تسجيل الدخول أولاً' }, 401);
  }
  const payload = await verifyJwt(token, c.env.JWT_SECRET);
  if (!payload) {
    return c.json({ error: 'انتهت صلاحية الجلسة أو التوكن غير صالح' }, 401);
  }
  c.set('user', {
    id: payload.sub,
    name: payload.name,
    email: payload.email,
    systemRole: payload.role,
  });
  await next();
});
