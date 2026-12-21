import { sessionOf } from "../../utils/http";

export default defineEventHandler((event) => {
  const session = sessionOf(event);
  const { id, email, name, role, theme } = session.user;
  return { user: { id, email, name, role, theme }, csrf: session.csrf };
});
