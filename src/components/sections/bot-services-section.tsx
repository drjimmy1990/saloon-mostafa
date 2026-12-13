"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useAppStore } from "@/lib/store";
import { t, isRTL } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { ClipboardList, Loader2, Save, Building2, Globe, Copy, RotateCcw } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";

interface BranchItem {
  id: string;
  name: string;
  nameAr?: string;
  isActive?: boolean;
}

const GLOBAL_SCOPE = "global";

export function BotServicesSection() {
  const { locale, userRole } = useAppStore();
  const rtl = isRTL(locale);
  const isDemo = userRole === "demo";

  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [selectedScope, setSelectedScope] = useState<string>(GLOBAL_SCOPE);
  const [textsByKey, setTextsByKey] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedScope, setSavedScope] = useState<string | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [settingsRes, branchesRes] = await Promise.all([
          fetch("/api/settings"),
          fetch("/api/branches"),
        ]);

        if (settingsRes.ok) {
          const data: Record<string, string> = await settingsRes.json();
          const map: Record<string, string> = {};
          for (const [k, v] of Object.entries(data || {})) {
            if (k === "bot_services_text" || k.startsWith("bot_services_text_")) {
              map[k] = v || "";
            }
          }
          setTextsByKey(map);
        }

        if (branchesRes.ok) {
          const branchData = await branchesRes.json();
          setBranches(Array.isArray(branchData) ? branchData : []);
        }
      } catch (err) {
        console.error("Failed to fetch bot services settings/branches", err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const activeKey = useMemo(
    () => (selectedScope === GLOBAL_SCOPE ? "bot_services_text" : `bot_services_text_${selectedScope}`),
    [selectedScope]
  );

  const activeBranch = useMemo(
    () => branches.find((b) => b.id === selectedScope) || null,
    [branches, selectedScope]
  );

  const currentText = textsByKey[activeKey] ?? "";
  const globalText = textsByKey["bot_services_text"] ?? "";
  const isBranchScope = selectedScope !== GLOBAL_SCOPE;
  const hasBranchCustom = isBranchScope && currentText.trim().length > 0;

  const setCurrentText = (val: string) => {
    setTextsByKey((prev) => ({ ...prev, [activeKey]: val }));
  };

  const handleCopyFromGlobal = () => {
    if (!globalText.trim()) return;
    setCurrentText(globalText);
  };

  const handleSave = async (overrideValue?: string) => {
    setSaving(true);
    setSavedScope(null);
    const valueToSave = overrideValue !== undefined ? overrideValue : currentText;
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          [activeKey]: valueToSave,
        }),
      });
      if (res.ok) {
        if (overrideValue !== undefined) {
          setCurrentText(overrideValue);
        }
        setSavedScope(activeKey);
        setTimeout(() => setSavedScope(null), 3000);
      } else {
        const data = await res.json();
        alert(data?.error || "Failed to save settings");
      }
    } catch (err) {
      console.error("Failed to save bot services text", err);
      alert("An error occurred while saving");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6" dir={rtl ? "rtl" : "ltr"}>
      {/* Page Header */}
      <div className="space-y-1">
        <h2 className={cn("text-2xl font-bold tracking-tight", rtl && "font-arabic text-right")}>
          {t(locale, "botServices.title")}
        </h2>
        <p className={cn("text-muted-foreground text-sm", rtl && "font-arabic text-right")}>
          {t(locale, "botServices.subtitle")}
        </p>
      </div>

      {/* Branch Scope Selector */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSelectedScope(GLOBAL_SCOPE)}
          className={cn(
            "inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-sm font-medium transition-all",
            selectedScope === GLOBAL_SCOPE
              ? "bg-primary text-primary-foreground border-primary shadow-sm"
              : "bg-card hover:bg-muted/70 border-border text-foreground",
            rtl && "font-arabic"
          )}
        >
          <Globe className="w-4 h-4 shrink-0" />
          <span>{rtl ? "النص العام (الافتراضي)" : "Global (Default)"}</span>
        </button>

        {branches.map((branch) => {
          const bKey = `bot_services_text_${branch.id}`;
          const isCustom = (textsByKey[bKey] || "").trim().length > 0;
          const isSelected = selectedScope === branch.id;
          const displayName = branch.nameAr?.trim() || branch.name;

          return (
            <button
              key={branch.id}
              type="button"
              onClick={() => setSelectedScope(branch.id)}
              className={cn(
                "inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-sm font-medium transition-all",
                isSelected
                  ? "bg-primary text-primary-foreground border-primary shadow-sm"
                  : "bg-card hover:bg-muted/70 border-border text-foreground",
                rtl && "font-arabic"
              )}
            >
              <Building2 className="w-4 h-4 shrink-0" />
              <span>{displayName}</span>
              <Badge
                variant={isSelected ? "secondary" : "outline"}
                className={cn(
                  "text-[10px] px-1.5 py-0 h-5",
                  isCustom
                    ? isSelected
                      ? "bg-white/20 text-white border-transparent"
                      : "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-800"
                    : isSelected
                      ? "bg-white/15 text-white/90 border-transparent"
                      : "text-muted-foreground"
                )}
              >
                {isCustom
                  ? rtl ? "مخصص" : "Custom"
                  : rtl ? "افتراضي" : "Inherits Global"}
              </Badge>
            </button>
          );
        })}
      </div>

      {/* Configuration Card */}
      <Card>
        <CardHeader>
          <div className={cn("flex flex-wrap items-start justify-between gap-3", rtl && "flex-row-reverse")}>
            <div className="space-y-1.5">
              <CardTitle className={cn("flex items-center gap-2", rtl ? "flex-row-reverse text-right font-arabic" : "flex-row")}>
                <ClipboardList className="w-5 h-5 text-primary" />
                {isBranchScope
                  ? rtl
                    ? `تعليمات وخدمات البوت — فرع ${activeBranch?.nameAr || activeBranch?.name || ""}`
                    : `Bot Instructions & Services — ${activeBranch?.name || ""}`
                  : rtl
                    ? "تعليمات وخدمات البوت — النص العام (الافتراضي)"
                    : "Bot Instructions & Services — Global Default"}
              </CardTitle>
              <CardDescription className={cn(rtl && "font-arabic text-right")}>
                {isBranchScope
                  ? rtl
                    ? "هذا النص مخصص لرقم واتساب هذا الفرع فقط. إذا تركتيه فارغاً، سيستخدم البوت النص العام تلقائياً."
                    : "Applies exclusively to this branch's WhatsApp bot and deposit toggle. Leave empty to automatically inherit the Global Default."
                  : rtl
                    ? "هذا هو النص الافتراضي الذي يستخدمه البوت لأي فرع ليس له نص مخصص."
                    : "Default fallback instructions used by n8n for any branch without custom instructions."}
              </CardDescription>
            </div>

            {isBranchScope && (
              <div className={cn("flex flex-wrap items-center gap-2", rtl && "flex-row-reverse")}>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCopyFromGlobal}
                  disabled={saving || isDemo || !globalText.trim()}
                  className={cn("gap-1.5", rtl && "font-arabic")}
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{rtl ? "نسخ من النص العام" : "Copy from Global"}</span>
                </Button>
                {hasBranchCustom && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleSave("")}
                    disabled={saving || isDemo}
                    className={cn("gap-1.5 text-muted-foreground hover:text-destructive", rtl && "font-arabic")}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{rtl ? "الرجوع للافتراضي" : "Reset to Global"}</span>
                  </Button>
                )}
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2">
            <div className={cn("flex items-center justify-between gap-2", rtl && "flex-row-reverse")}>
              <Label className={cn(rtl && "font-arabic text-right block")}>
                {rtl ? "نص الخدمات وتفاصيل الأسعار والسياسات" : "Services, Pricing & Policies Text"}
              </Label>
              <span className="text-xs text-muted-foreground tabular-nums">
                {currentText.length.toLocaleString()} {rtl ? "حرف" : "chars"}
              </span>
            </div>
            <Textarea
              value={currentText}
              onChange={(e) => setCurrentText(e.target.value)}
              disabled={isDemo}
              placeholder={
                isBranchScope
                  ? rtl
                    ? "فارغ حالياً (يستخدم النص العام تلقائياً) — اضغطي 'نسخ من النص العام' لتعديله لهذا الفرع أو اكتبي تعليمات الفرع هنا..."
                    : "Currently empty (inherits Global Default) — click 'Copy from Global' to customize for this branch..."
                  : t(locale, "botServices.placeholder")
              }
              className={cn("min-h-[380px] font-sans text-base leading-relaxed p-4", rtl && "text-right font-arabic")}
              dir={rtl ? "rtl" : "ltr"}
            />
          </div>

          <div className={cn("flex items-center gap-3", rtl && "flex-row-reverse")}>
            <Button onClick={() => handleSave()} disabled={saving || isDemo} className="gap-2">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span className={cn(rtl && "font-arabic")}>
                {isBranchScope
                  ? rtl
                    ? `حفظ تعليمات فرع ${activeBranch?.nameAr || activeBranch?.name || ""}`
                    : `Save ${activeBranch?.name || "Branch"} Instructions`
                  : t(locale, "save")}
              </span>
            </Button>
            {savedScope === activeKey && (
              <span className={cn("text-sm text-emerald-600 dark:text-emerald-400", rtl && "font-arabic")}>
                ✓ {t(locale, "botServices.saved")}
              </span>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
