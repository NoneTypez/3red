// The parts of gltf-validator (no bundled types) that the GLB export check (7.2) and its tests use.
declare module 'gltf-validator' {
  export interface ValidationMessage {
    code: string
    message: string
    /** 0 error, 1 warning, 2 info, 3 hint. */
    severity: 0 | 1 | 2 | 3
    pointer?: string
  }

  export interface ValidationReport {
    issues: {
      numErrors: number
      numWarnings: number
      numInfos: number
      numHints: number
      messages: ValidationMessage[]
    }
    info?: { totalVertexCount?: number; totalTriangleCount?: number }
  }

  export function validateBytes(
    data: Uint8Array,
    options?: { maxIssues?: number; ignoredIssues?: string[] }
  ): Promise<ValidationReport>
}
