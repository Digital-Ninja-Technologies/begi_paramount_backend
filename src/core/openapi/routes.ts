import { Router } from "express";
import swaggerUi from "swagger-ui-express";
import { apiReference } from "@scalar/express-api-reference";
import { openApiDocument } from "./document";

const router = Router();

router.get("/openapi.json", (_req, res) => res.json(openApiDocument));
router.use("/swagger", swaggerUi.serve, swaggerUi.setup(openApiDocument));
router.use("/docs", apiReference({ spec: { url: "/api/openapi.json" } }));

export default router;
