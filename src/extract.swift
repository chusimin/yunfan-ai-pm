import Foundation
import PDFKit
if let pdf = PDFDocument(url: URL(fileURLWithPath: CommandLine.arguments[1])), !pdf.isLocked {
 for i in 0..<pdf.pageCount {
  if let text = pdf.page(at: i)?.string, !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
   print("[第 \(i+1) 页]\n\(text)")
  }
 }
}
