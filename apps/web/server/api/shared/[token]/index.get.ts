import { sharedAnswer } from "../../../utils/shared";

// A report someone shared by its link: no sign-in, nothing but the report.
export default defineEventHandler((event) => sharedAnswer(event));
