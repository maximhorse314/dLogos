import jwt from "jsonwebtoken";

export const getDynamicUser = async (authorization?: string) => {
  if (!authorization) {
    throw new Error("Dynamic auth error: No authorization header provided");
  }

  const authToken = authorization.replaceAll("Bearer ", "");

  try {
    const user = await jwt.verify(
      authToken,
      process.env.SUPABASE_JWT_SECRET as string,
    );

    if (!user) {
      throw new Error("Supabase auth error: No Dynamic User");
    }
    
    return user;
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      throw new Error("Supabase auth error: Invalid dynamic token");
    } else if (error instanceof jwt.TokenExpiredError) {
      throw new Error("Supabase auth error: Dynamic token expired");
    } else {
      throw new Error(`Supabase auth error: ${(error as Error).message}`);
    }
  }  
};
