import { Suspense } from "react";
import AttendClient from "./AttendClient";

export default function AttendScanPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center">Loading scanner...</div>}>
      <AttendClient />
    </Suspense>
  );
}
