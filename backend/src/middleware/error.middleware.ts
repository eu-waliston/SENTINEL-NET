import type {
    NextFunction,
    Request,
    Response
} from "express";

export function errorMiddleware(
    error: unknown,
    req: Request,
    res: Response,
    _next: NextFunction
): void {
    console.error("[SentinelNet API Error]", {
        method: req.method,
        path: req.originalUrl,
        error
    });

    res.status(500).json({
        success: false,
        message: "Internal server error"
    });
}