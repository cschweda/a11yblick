import { publicAnswer } from "../../utils/public-summary";

// The public summary (design §10.5). publicSummary() decides what it carries; nothing is added here.
export default defineEventHandler(() => publicAnswer());
