import { ReadCacheManager } from './read-cache-manager.js';
import * as fs from 'fs/promises';

export class SmartReadLimiter {
  private cacheManager: ReadCacheManager;
  private maxReadSize: number;

  constructor(cacheManager: ReadCacheManager) {
    this.cacheManager = cacheManager;
    this.maxReadSize = 5000; // characters (approx 1250 tokens)
  }

  async smartRead(
    filePath: string, 
    options: { offset?: number; limit?: number; forceRefresh?: boolean } = {}
  ): Promise<string> {
    try {
      // Direct file read wrapper for the cache manager
      const fileReader = async (path: string, opts: any) => {
        // If it's a partial read request, just do it
        if (opts.offset !== undefined || opts.limit !== undefined) {
          return await this.readFilePart(path, opts.offset || 0, opts.limit);
        }
        return await fs.readFile(path, 'utf8');
      };

      // Check file size first
      const fileSize = await this.getFileSize(filePath);
      
      // If file is too large and no specific range requested, apply smart limiting
      if (fileSize > this.maxReadSize && options.offset === undefined && options.limit === undefined) {
        return await this.readEssentialParts(filePath, fileSize);
      }

      // Otherwise use cached read
      if (!options.forceRefresh) {
        return await this.cacheManager.readWithCache(filePath, options, fileReader);
      }

      return await fileReader(filePath, options);
      
    } catch (error: any) {
      console.error(`Error reading ${filePath}:`, error);
      return `Error reading file: ${error.message}`;
    }
  }

  private async readEssentialParts(filePath: string, fileSize: number): Promise<string> {
    const results: string[] = [];

    // Read beginning (typically 20% of file, max 1000 chars)
    const beginningSize = Math.min(1000, Math.floor(fileSize * 0.2));
    results.push(await this.readFilePart(filePath, 0, beginningSize));

    // Read middle for code files
    if (this.isCodeFile(filePath)) {
      const middleStart = Math.floor(fileSize / 2) - 500;
      const middleSize = Math.min(1000, Math.floor(fileSize * 0.3));
      if (middleStart > 0) {
        results.push(await this.readFilePart(filePath, middleStart, middleSize));
      }
    }

    // Read end (typically 20% of file, max 1000 chars)
    const endStart = Math.max(0, fileSize - 1000);
    const endSize = Math.min(1000, Math.floor(fileSize * 0.2));
    results.push(await this.readFilePart(filePath, endStart, endSize));

    return results.join('\n\n--- ESSENTIAL PARTS (File truncated for optimization) ---\n\n');
  }

  private async readFilePart(filePath: string, offset: number, limit?: number): Promise<string> {
    const handle = await fs.open(filePath, 'r');
    try {
      const buffer = Buffer.alloc(limit || 1000);
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, offset);
      return buffer.toString('utf8', 0, bytesRead);
    } finally {
      await handle.close();
    }
  }

  private isCodeFile(filePath: string): boolean {
    const codeExtensions = ['.js', '.ts', '.jsx', '.tsx', '.py', '.java', '.c', '.cpp', '.h', '.hpp', '.cs', '.go', '.rs'];
    return codeExtensions.some(ext => filePath.endsWith(ext));
  }

  private async getFileSize(filePath: string): Promise<number> {
    try {
      const stats = await fs.stat(filePath);
      return stats.size;
    } catch (error) {
      return 0;
    }
  }
}
