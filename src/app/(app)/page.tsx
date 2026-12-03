import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { t } from "@/i18n";

export default function HomePage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{t.home.title}</h1>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t.app.tagline}</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">{t.home.empty}</CardContent>
      </Card>
    </div>
  );
}
