import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { t } from "@/i18n";
import { CvUpload } from "./cv-upload";

export const metadata: Metadata = { title: t.upload.title };

export default function NewCandidatePage() {
  return (
    <Card className="mx-auto max-w-2xl">
      <CardHeader>
        <CardTitle className="text-xl">{t.upload.title}</CardTitle>
        <CardDescription>{t.upload.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <CvUpload />
      </CardContent>
    </Card>
  );
}
