export class ReadCacheManager {
  private cache: Map<string, { content: string; timestamp: number }>;
  private maxCacheSize: number;
  private ttl: number;
  private stats: { hits: number; misses: number; evictions: number };

  constructor() {
    this.cache = new Map();
    this.maxCacheSize = 50;
    this.ttl = 5 * 60 * 1000; // 5 minutes
    this.stats = {
      hits: 0,
      misses: 0,
      evictions: 0
    };
  }

  async readWithCache(
    filePath: string, 
    options: { offset?: number; limit?: number } = {},
    reader: (path: string, opts: any) => Promise<string>
  ): Promise<string> {
    const cacheKey = this.generateCacheKey(filePath, options);
    
    // Check cache
    if (this.cache.has(cacheKey)) {
      const cached = this.cache.get(cacheKey)!;
      if (Date.now() - cached.timestamp < this.ttl) {
        this.stats.hits++;
        return cached.content;
      }
    }

    this.stats.misses++;
    
    // Read from filesystem using provided reader
    const content = await reader(filePath, options);
    
    // Cache the result
    this.setCache(cacheKey, content);
    
    return content;
  }

  private generateCacheKey(filePath: string, options: { offset?: number; limit?: number }): string {
    return `${filePath}:${options.offset || 0}:${options.limit || 'all'}`;
  }

  private setCache(key: string, content: string): void {
    // Evict old entries if cache is full
    if (this.cache.size >= this.maxCacheSize) {
      this.evictOldEntries();
    }

    this.cache.set(key, {
      content,
      timestamp: Date.now()
    });
  }

  private evictOldEntries(): void {
    const entries = Array.from(this.cache.entries())
      .sort((a, b) => a[1].timestamp - b[1].timestamp);
    
    const evictCount = Math.floor(this.maxCacheSize * 0.3);
    
    for (let i = 0; i < evictCount; i++) {
      this.cache.delete(entries[i][0]);
      this.stats.evictions++;
    }
  }

  getStats() {
    const total = this.stats.hits + this.stats.misses;
    const hitRate = total > 0 ? (this.stats.hits / total * 100).toFixed(1) : '0.0';
    
    return {
      ...this.stats,
      hitRate: `${hitRate}%`,
      cacheSize: this.cache.size
    };
  }

  clearCache(): void {
    this.cache.clear();
    this.stats = { hits: 0, misses: 0, evictions: 0 };
  }
}
