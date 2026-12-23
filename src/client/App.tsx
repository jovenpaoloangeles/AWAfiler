import { useState, useCallback } from "react";
import { HashRouter, Routes, Route } from "react-router-dom";
import { toast } from "sonner";
import { ThemeProvider } from "@/components/theme-provider";
import { Sidebar } from "@/components/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { CalendarView } from "@/components/calendar-view";
import { TableView } from "@/components/table-view";
import { ContextLibrary } from "@/components/context-library";
import { Settings } from "@/components/settings";
import { GeneratePdfDialog } from "@/components/generate-pdf-dialog";
import { ExportExcelDialog } from "@/components/export-excel-dialog";
import { DamagedDataNotice } from "@/components/recovery";
import { api } from "@/lib/api";
import { backupReminder, downloadBackup, getLastBackup, pickAndRestore } from "@/lib/backup";

function App() {
  const [pdfDialogOpen, setPdfDialogOpen] = useState(false);
  const [excelDialogOpen, setExcelDialogOpen] = useState(false);

  const [backupNote, setBackupNote] = useState(() =>
    backupReminder(api.getEntries(), getLastBackup(), new Date())
  );

  const handleBackupData = useCallback(() => {
    try {
      downloadBackup();
      setBackupNote(null);
      toast.success("Backup created successfully");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create backup");
    }
  }, []);

  const handleRestoreData = useCallback(async () => {
    try {
      if (await pickAndRestore()) window.location.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to restore backup");
    }
  }, []);

  return (
    <ThemeProvider defaultTheme="dark">
      <HashRouter>
        <div className="flex h-screen overflow-hidden">
          <Sidebar
            onGeneratePdf={() => setPdfDialogOpen(true)}
            onExportExcel={() => setExcelDialogOpen(true)}
            onBackupData={handleBackupData}
            onRestoreData={handleRestoreData}
            backupNote={backupNote}
          />
          <main className="flex-1 overflow-auto bg-background p-6">
            <DamagedDataNotice />
            <Routes>
              <Route path="/" element={<CalendarView />} />
              <Route path="/table" element={<TableView />} />
              <Route path="/context" element={<ContextLibrary />} />
              <Route path="/settings" element={<Settings />} />
            </Routes>
          </main>
          <GeneratePdfDialog
            open={pdfDialogOpen}
            onOpenChange={setPdfDialogOpen}
          />
          <ExportExcelDialog
            open={excelDialogOpen}
            onOpenChange={setExcelDialogOpen}
          />
          {/* Not bottom-right: that covers the Save button in the side panels */}
          <Toaster position="top-center" />
        </div>
      </HashRouter>
    </ThemeProvider>
  );
}

export default App;
