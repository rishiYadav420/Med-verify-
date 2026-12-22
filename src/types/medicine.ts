export interface VerificationResult {
  isReal: boolean;
  medicineName: string;
  mg: string;
  benefits: string[];
  dosageTime: string;
  manufacturer: string;
  batchNumber: string;
  expiryDate: string;
  detectedQrText: string;
  barcode?: string;
  confidence: string;
  reason: string;
}

export interface ScanHistoryItem {
  id: string;
  timestamp: string;
  source: "upload" | "barcode" | "camera" | "name";
  previewUrl: string;
  result: VerificationResult;
}
