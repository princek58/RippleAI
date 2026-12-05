export class TourError extends Error {
  public readonly code: string;
  public readonly statusCode: number;

  constructor(code: string, message: string, statusCode: number = 400) {
    super(message);
    this.name = 'TourError';
    this.code = code;
    this.statusCode = statusCode;
    Object.setPrototypeOf(this, TourError.prototype);
  }
}

export class ProjectFilesMissingError extends TourError {
  constructor(message = 'Project files are missing. Upload the ZIP again') {
    super('PROJECT_FILES_MISSING', message, 409);
    this.name = 'ProjectFilesMissingError';
  }
}
