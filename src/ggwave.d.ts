declare module 'ggwave' {
  type Module = {
    disableLog(): void
    getDefaultParameters(): {
      sampleRateInp: number
      sampleFormatInp: unknown
      sampleFormatOut: unknown
    }
    SampleFormat: { GGWAVE_SAMPLE_FORMAT_F32: unknown }
    ProtocolId: { GGWAVE_PROTOCOL_AUDIBLE_FASTEST: unknown }
    init(options: object): number
    free(id: number): void
    encode(id: number, bytes: Uint8Array, protocol: unknown, volume: number): Int8Array
    decode(id: number, bytes: Int8Array): Int8Array
  }
  export default function factory(options?: { print: () => void }): Promise<Module>
}
