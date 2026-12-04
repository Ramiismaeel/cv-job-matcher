"use client";

import { useState, useTransition, type ReactNode } from "react";
import { ChevronDown, Loader2, Plus, X } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  RADIUS_OPTIONS,
  fieldErrors as toFieldErrors,
  searchFormSchema,
  type SearchFormInput,
} from "@/lib/candidates/search-form";
import { LANGUAGE_LEVELS, type Language, type LanguageLevel } from "@/lib/cv/profile-schema";
import { format, t } from "@/i18n";
import { startSearchAction } from "./actions";

type Values = Omit<SearchFormInput, "languages" | "skills"> & {
  skills: string[];
  languages: Language[];
};

function Field({
  id,
  label,
  error,
  children,
  className,
}: {
  id: string;
  label: string;
  error?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <Label htmlFor={id} className="mb-2">
        {label}
      </Label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="mt-1 text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function CandidateForm({
  initial,
  suggestions,
}: {
  initial: Values;
  suggestions: string[];
}) {
  const [values, setValues] = useState<Values>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [newSkill, setNewSkill] = useState("");
  const [pending, startTransition] = useTransition();

  const set = <K extends keyof Values>(key: K, value: Values[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  const inputProps = (key: keyof Values) => ({
    id: key,
    name: key,
    "aria-invalid": Boolean(errors[key]),
    "aria-describedby": errors[key] ? `${key}-error` : undefined,
  });

  function addSkill() {
    const skill = newSkill.trim();
    if (skill && !values.skills.some((s) => s.toLowerCase() === skill.toLowerCase())) {
      set("skills", [...values.skills, skill]);
    }
    setNewSkill("");
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const parsed = searchFormSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(toFieldErrors(parsed.error));
      setFormError(t.candidate.errors.invalid);
      return;
    }
    setErrors({});
    setFormError(null);
    startTransition(async () => {
      const result = await startSearchAction(parsed.data);
      // On success the action redirects; we only get here on errors.
      setErrors(result.fieldErrors ?? {});
      setFormError(result.error ?? null);
    });
  }

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <Card>
        <CardHeader>
          <CardTitle>{t.candidate.sections.personal}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-6">
          <Field
            id="fullName"
            label={t.candidate.fields.fullName}
            error={errors.fullName}
            className="sm:col-span-6"
          >
            <Input
              {...inputProps("fullName")}
              value={values.fullName}
              onChange={(e) => set("fullName", e.target.value)}
              autoComplete="off"
            />
          </Field>
          <Field
            id="street"
            label={t.candidate.fields.street}
            error={errors.street}
            className="sm:col-span-6"
          >
            <Input
              {...inputProps("street")}
              value={values.street ?? ""}
              onChange={(e) => set("street", e.target.value)}
              autoComplete="off"
            />
          </Field>
          <Field
            id="postalCode"
            label={t.candidate.fields.postalCode}
            error={errors.postalCode}
            className="sm:col-span-2"
          >
            <Input
              {...inputProps("postalCode")}
              value={values.postalCode ?? ""}
              onChange={(e) => set("postalCode", e.target.value)}
              inputMode="numeric"
              autoComplete="off"
            />
          </Field>
          <Field
            id="city"
            label={t.candidate.fields.city}
            error={errors.city}
            className="sm:col-span-4"
          >
            <Input
              {...inputProps("city")}
              value={values.city}
              onChange={(e) => set("city", e.target.value)}
              autoComplete="off"
            />
          </Field>
          <Field
            id="email"
            label={t.candidate.fields.email}
            error={errors.email}
            className="sm:col-span-3"
          >
            <Input
              {...inputProps("email")}
              type="email"
              value={values.email ?? ""}
              onChange={(e) => set("email", e.target.value)}
              autoComplete="off"
            />
          </Field>
          <Field
            id="phone"
            label={t.candidate.fields.phone}
            error={errors.phone}
            className="sm:col-span-3"
          >
            <Input
              {...inputProps("phone")}
              type="tel"
              value={values.phone ?? ""}
              onChange={(e) => set("phone", e.target.value)}
              autoComplete="off"
            />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t.candidate.sections.search}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-6">
          <Field
            id="desiredJob"
            label={t.candidate.fields.desiredJob}
            error={errors.desiredJob}
            className="sm:col-span-6"
          >
            <Input
              {...inputProps("desiredJob")}
              value={values.desiredJob}
              onChange={(e) => set("desiredJob", e.target.value)}
            />
            {suggestions.length > 0 ? (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted-foreground">
                  {t.candidate.fields.suggestions}
                </span>
                {suggestions.map((s) => (
                  <Button
                    key={s}
                    type="button"
                    size="sm"
                    variant={values.desiredJob === s ? "default" : "outline"}
                    className="h-7 rounded-full"
                    onClick={() => set("desiredJob", s)}
                  >
                    {s}
                  </Button>
                ))}
              </div>
            ) : null}
          </Field>
          <Field
            id="searchCity"
            label={t.candidate.fields.searchCity}
            error={errors.searchCity}
            className="sm:col-span-3"
          >
            <Input
              {...inputProps("searchCity")}
              value={Number(values.radiusKm) === 0 ? "" : (values.searchCity ?? "")}
              placeholder={
                Number(values.radiusKm) === 0 ? t.candidate.fields.searchCityNationwide : undefined
              }
              disabled={Number(values.radiusKm) === 0}
              onChange={(e) => set("searchCity", e.target.value)}
            />
          </Field>
          <Field
            id="radiusKm"
            label={t.candidate.fields.radiusKm}
            error={errors.radiusKm}
            className="sm:col-span-3"
          >
            <Select
              value={String(values.radiusKm)}
              onValueChange={(v) => set("radiusKm", Number(v))}
            >
              <SelectTrigger id="radiusKm" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {RADIUS_OPTIONS.map((km) => (
                  <SelectItem key={km} value={String(km)}>
                    {km === 0
                      ? t.candidate.fields.radiusNationwide
                      : format(t.candidate.fields.radiusOption, { km })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field
            id="applicationsWanted"
            label={t.candidate.fields.applicationsWanted}
            error={errors.applicationsWanted}
            className="sm:col-span-3"
          >
            <Input
              {...inputProps("applicationsWanted")}
              type="number"
              min={1}
              max={30}
              value={String(values.applicationsWanted ?? "")}
              onChange={(e) => set("applicationsWanted", e.target.value)}
            />
          </Field>
          <Field
            id="threshold"
            label={t.candidate.fields.threshold}
            error={errors.threshold}
            className="sm:col-span-3"
          >
            <Input
              {...inputProps("threshold")}
              type="number"
              min={30}
              max={100}
              value={String(values.threshold ?? "")}
              onChange={(e) => set("threshold", e.target.value)}
            />
          </Field>
        </CardContent>
      </Card>

      <Collapsible defaultOpen={false}>
        <Card>
          <CardHeader>
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="group flex w-full items-center justify-between text-left"
              >
                <div className="space-y-1.5">
                  <CardTitle>{t.candidate.sections.profile}</CardTitle>
                  <CardDescription>{t.candidate.sections.profileHint}</CardDescription>
                </div>
                <ChevronDown
                  className="size-5 transition-transform group-data-[state=open]:rotate-180"
                  aria-hidden
                />
              </button>
            </CollapsibleTrigger>
          </CardHeader>
          <CollapsibleContent>
            <CardContent className="space-y-6">
              <div>
                <Label htmlFor="new-skill" className="mb-2">
                  {t.candidate.fields.skills}
                </Label>
                <div className="mb-3 flex flex-wrap gap-2">
                  {values.skills.map((skill) => (
                    <Badge key={skill} variant="secondary" className="gap-1 pr-1">
                      {skill}
                      <button
                        type="button"
                        className="rounded-full p-0.5 hover:bg-muted-foreground/20"
                        aria-label={format(t.candidate.fields.removeSkill, { skill })}
                        onClick={() =>
                          set(
                            "skills",
                            values.skills.filter((s) => s !== skill),
                          )
                        }
                      >
                        <X className="size-3" aria-hidden />
                      </button>
                    </Badge>
                  ))}
                </div>
                <div className="flex gap-2">
                  <Input
                    id="new-skill"
                    value={newSkill}
                    placeholder={t.candidate.fields.addSkill}
                    onChange={(e) => setNewSkill(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addSkill();
                      }
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={addSkill}
                    aria-label={t.candidate.fields.addSkill}
                  >
                    <Plus aria-hidden />
                  </Button>
                </div>
                {errors.skills ? (
                  <p className="mt-1 text-sm text-destructive">{errors.skills}</p>
                ) : null}
              </div>

              <fieldset className="space-y-2">
                <legend className="mb-2 text-sm font-medium">{t.candidate.fields.languages}</legend>
                {values.languages.map((language, index) => (
                  <div key={index} className="flex gap-2">
                    <Input
                      aria-label={t.candidate.fields.languageName}
                      value={language.name}
                      onChange={(e) =>
                        set(
                          "languages",
                          values.languages.map((l, i) =>
                            i === index ? { ...l, name: e.target.value } : l,
                          ),
                        )
                      }
                    />
                    <Select
                      value={language.level}
                      onValueChange={(level) =>
                        set(
                          "languages",
                          values.languages.map((l, i) =>
                            i === index ? { ...l, level: level as LanguageLevel } : l,
                          ),
                        )
                      }
                    >
                      <SelectTrigger
                        className="w-36 shrink-0 sm:w-56"
                        aria-label={t.candidate.fields.languageLevel}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {LANGUAGE_LEVELS.map((level) => (
                          <SelectItem key={level} value={level}>
                            {t.candidate.levels[level]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={t.candidate.fields.removeLanguage}
                      onClick={() =>
                        set(
                          "languages",
                          values.languages.filter((_, i) => i !== index),
                        )
                      }
                    >
                      <X aria-hidden />
                    </Button>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => set("languages", [...values.languages, { name: "", level: "B1" }])}
                >
                  <Plus aria-hidden />
                  {t.candidate.fields.addLanguage}
                </Button>
                {errors.languages ? (
                  <p className="text-sm text-destructive">{errors.languages}</p>
                ) : null}
              </fieldset>

              <Field id="summary" label={t.candidate.fields.summary} error={errors.summary}>
                <Textarea
                  {...inputProps("summary")}
                  rows={4}
                  value={values.summary}
                  onChange={(e) => set("summary", e.target.value)}
                />
              </Field>
            </CardContent>
          </CollapsibleContent>
        </Card>
      </Collapsible>

      <div className="flex flex-col items-end gap-3" aria-live="polite">
        {formError ? (
          <Alert variant="destructive" className="w-full">
            <AlertDescription>{formError}</AlertDescription>
          </Alert>
        ) : null}
        <Button type="submit" size="lg" className="w-full sm:w-auto" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          {pending ? t.candidate.submitting : t.candidate.submit}
        </Button>
      </div>
    </form>
  );
}
