"use client";

import { useEffect } from "react";
import { useLocale } from "next-intl";
import { useRouter } from "next/navigation";
import { AssistantChat } from "@/components/AssistantWidget";

export default function StudentAssistantPage() {
  const router = useRouter();
  const locale = useLocale();

  useEffect(() => {
    const role = localStorage.getItem("pui_role");
    if (role !== "STUDENT" && role !== "A1") {
      router.replace(`/${locale}/login`);
    }
  }, [locale, router]);

  return <AssistantChat role="STUDENT" variant="page" />;
}
