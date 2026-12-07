const maxFileSize = 10 * 1024 * 1024;
export const projectUploadLimits={fileSize:maxFileSize,files:1,fields:10};
const allowedExtensions = new Set(['pdf','jpg','jpeg','png','docx','csv','txt']);
let testMulter;
export function setMulterForTests(value) { testMulter=value; }

// Load Multer only when a multipart upload is attempted so the rest of the API
// remains available if optional integrations have not been installed yet.
export async function projectFileUpload(req, res, next) {
  try {
    const imported = testMulter ? {default:testMulter} : await import('multer');
    const multer = imported.default;
    const upload = multer({
      storage: multer.memoryStorage(),
      limits: projectUploadLimits,
      fileFilter(_req, file, callback) {
        const name = String(file.originalname || '').replaceAll('\\','/').split('/').at(-1);
        const extension = name?.split('.').at(-1)?.toLowerCase();
        if (!allowedExtensions.has(extension)) return callback(new Error('Allowed files: PDF, JPG, PNG, DOCX, CSV, and TXT'));
        callback(null, true);
      }
    }).single('file');
    upload(req, res, next);
  } catch (error) { next(error); }
}
