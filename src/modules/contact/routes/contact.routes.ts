import { Router } from "express";
import { authRequired, authorize } from "../../../api/middlewares/auth";
import { validate } from "../../../common/validations/validate";
import { ContactController } from "../controllers/contact.controller";
import { CreateContactSubmissionValidator } from "../validators/contact.validator";
import { createRateLimiter } from "../../../api/middlewares/rateLimit";

const router = Router();
const controller = new ContactController();

const contactLimit = createRateLimiter(
  5,
  30 * 60 * 1000,
  "Too many contact submissions. Please try again later.",
);

router.post("/", contactLimit, validate(CreateContactSubmissionValidator), controller.create);

router.get(
  "/admin",
  authRequired,
  authorize("Contact:READ"),
  controller.listAll,
);

router.get(
  "/admin/:id",
  authRequired,
  authorize("Contact:READ"),
  controller.getById,
);

export default router;
