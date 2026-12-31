import { Router } from "express";
import { authRequired, requireSuperAdmin } from "../../api/middlewares/auth";
import { validate } from "../../common/validations/validate";
import { CompanyController } from "./controllers/company.controller";
import { CompanyReferralStatusValidator, CreateCompanyValidator, UpdateCompanyValidator } from "./validators/company.validator";

const router = Router();
const controller = new CompanyController();
router.use(authRequired, requireSuperAdmin);
router.get("/", controller.list);
router.post("/", validate(CreateCompanyValidator), controller.create);
router.patch("/:companyId", validate(UpdateCompanyValidator), controller.update);
router.patch("/:companyId/referral-status", validate(CompanyReferralStatusValidator), controller.referralStatus);

export default router;
