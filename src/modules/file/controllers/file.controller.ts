import { Request, Response, NextFunction } from "express";
import { ForbiddenError } from "../../../common/errors/ForbiddenError";
import { NotFoundError } from "../../../common/errors/NotFoundError";
import { successResponse } from "../../../common/response/success-response";
import { FileModel } from "../models/file.model";
import { FileService } from "../services/file.service";

export class FileController {
  private fileService = new FileService();

  // Creates a private upload URL and binds the pending file record to the authenticated user.
  requestUploadUrl = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.fileService.requestUploadUrl({ ...req.body, ownerId: req.user!.userId });
      successResponse(res, "Presigned upload URL generated", result, 201);
    } catch (error) {
      next(error);
    }
  };

  // Verifies an uploaded storage object only after confirming the pending file belongs to the caller.
  completeUpload = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const file = await FileModel.findById(req.params.id).select("owner").lean();

      if (!file) throw new NotFoundError("File record not found");
      if (String(file.owner) !== req.user!.userId) throw new ForbiddenError("You can only complete your own uploads");

      const result = await this.fileService.completeUpload(String(req.params.id), req.body.uploadToken);
      successResponse(res, "File upload verified", { file: result.file, url: result.url });
    } catch (error) {
      next(error);
    }
  };

  // Returns a private download URL only to the owner or a super admin.
  getFile = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.fileService.getFileById(String(req.params.id));

      if (String(result.file.owner) !== req.user!.userId && !req.user!.isSuperAdmin) {
        throw new ForbiddenError("You can only access your own files");
      }

      successResponse(res, "File retrieved", { file: result.file, url: result.url });
    } catch (error) {
      next(error);
    }
  };
}
