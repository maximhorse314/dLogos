import { useEffect } from "react";
import { useRouter } from "next/router";

export default function VerifyAccount() {
  const router = useRouter();

  useEffect(() => {
    // Use router to redirect to the homepage with verify_account parameter
    router.replace("/petitions?verify_account=true");
  }, [router]);

  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="text-center">
        <p>Redirecting to verification page...</p>
      </div>
    </div>
  );
} 
