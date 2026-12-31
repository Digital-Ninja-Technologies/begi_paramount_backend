import { Router } from "express";
import { authRequired } from "../../../api/middlewares/auth";
import { validate } from "../../../common/validations/validate";
import { FileController } from "../controllers/file.controller";
import { CompleteUploadValidator, RequestUploadUrlValidator } from "../validators/file.validator";

const router = Router();
const controller = new FileController();

// File operations require a session so each pending upload can be bound to its owner.
router.use(authRequired);
router.post("/upload-url", validate(RequestUploadUrlValidator), controller.requestUploadUrl);
router.post("/:id/complete", validate(CompleteUploadValidator), controller.completeUpload);
router.get("/:id", controller.getFile);

export default router;
