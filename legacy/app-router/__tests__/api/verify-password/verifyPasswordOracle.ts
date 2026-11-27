// pages/api/verify-password.ts as of 70d938c71, verbatim: the oracle for the native route handler.
import { NextApiRequest, NextApiResponse } from "next";
import { serialize } from "cookie";

// The same password as in middleware
const PASSWORD = "WeNeedMoreDialogue"; // Keep this in sync with proxy.ts

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  // Only accept POST requests
  if (req.method !== "POST") {
    return res.status(405).json({ 
      success: false, 
      error: "Method not allowed",
      data: null
    });
  }

  const { password } = req.body;
  const isDev = process.env.NODE_ENV === "development";

  // Check if password matches
  if (password === PASSWORD) {
    // Set cookie for authentication
    const cookie = serialize("site-access", "granted", {
      httpOnly: true,
      secure: !isDev, // Only use secure in production
      // Lax (not Strict) so the cookie is sent on top-level navigations that
      // originate off-site — e.g. an investor opening a shared/emailed /pitch
      // link. With Strict, a returning visitor with a valid cookie would still
      // be bounced to the password page on that first cross-site navigation.
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 7, // 1 week
      path: "/",
    });

    // Log in development mode
    if (isDev) {
      console.log("Password authentication successful");
    }

    // Send the response with success and cookie
    res.setHeader("Set-Cookie", cookie);
    return res.status(200).json({
      success: true,
      error: null,
      data: null
    });
  }

  // Log failed attempts in development
  if (isDev) {
    console.log(`Password authentication failed. Received: "${password}", Expected: "${PASSWORD}"`);
  }

  // Password didn't match
  return res.status(401).json({
    success: false,
    error: "Invalid password",
    data: null
  });
} 