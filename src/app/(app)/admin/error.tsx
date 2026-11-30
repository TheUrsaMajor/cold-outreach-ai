"use client";
import { useEffect } from "react";

export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="card border-red-200 bg-red-50 p-6 text-sm text-red-800" role="alert">
      <div className="font-semibold">Something went wrong loading the admin page.</div>
      <p className="mt-1">The rest of the app is unaffected. Try again, and if it keeps happening check the server logs{error.digest ? ` (reference ${error.digest})` : ""}.</p>
      <button className="btn-secondary mt-3" onClick={() => reset()}>Try again</button>
    </div>
  );
}
