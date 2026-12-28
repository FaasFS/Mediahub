import Link from "next/link";
import { Button } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md py-32 text-center">
      <h1 className="text-xl font-semibold">Page not found</h1>
      <Button asChild className="mt-6"><Link href="/">Go to home</Link></Button>
    </main>
  );
}
