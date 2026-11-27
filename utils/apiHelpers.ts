import { ApiResponse } from "@/types/api";
import { NextApiRequest } from "next";
import { INTERNAL_API_USER_AGENT } from "@/constants";

/**
 * Create a successful API response
 * @param data - The data to return
 * @param message - Optional success message
 * @returns Formatted success response
 */
export function successResponse<T>(data?: T, message?: string): ApiResponse<T> {
  return {
    success: true,
    data,
    ...(message && { message })
  };
}

/**
 * Create an error API response
 * @param error - Developer-facing technical error detail (for logging/debugging)
 * @param message - Optional user-facing message the client can display verbatim
 * @returns Formatted error response
 */
export function errorResponse(error: string, message?: string): ApiResponse {
  return {
    success: false,
    error,
    ...(message && { message })
  };
}

/**
 * Custom API response for special cases
 */
export function apiResponse<T>(
  success: boolean, 
  options: { 
    data?: T,
    error?: string
  }
): ApiResponse<T> {
  return {
    success,
    ...options
  };
} 

/**
 * Make an internal API call with proper headers
 * @param req - The original request object
 * @param path - The API path to call (e.g., "/api/v2/users")
 * @param options - Fetch options
 * @returns Promise with the fetch response
 */
export async function makeInternalApiCall(
  req: NextApiRequest,
  path: string,
  options: RequestInit = {}
) {
  const protocol = req.headers["x-forwarded-proto"] || "http";
  const host = req.headers.host || "localhost:3000";
  const baseUrl = `${protocol}://${host}`;

  const defaultHeaders = {
    "Content-Type": "application/json",
    "User-Agent": INTERNAL_API_USER_AGENT,
    // Forward authentication headers
    ...(req.headers.authorization && { "Authorization": req.headers.authorization }),
    ...(req.headers.cookie && { "Cookie": req.headers.cookie }),
  };

  return fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      ...defaultHeaders,
      ...options.headers,
    },
  });
} 
