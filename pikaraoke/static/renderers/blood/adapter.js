// Input record 30, once at the start: name, vendor, backend and driver of the adapter, then the limits and the features
// of the device, then the PCI device id, the smallest subgroup size and the graphics memory in MiB (0 when unknown).
// A browser shows no backend, no driver, no device id and no memory, and can hide the other texts, so they are empty or
// 0 then.
// adapterRecord in host/blood/main.blood is the same for the native host.
import { real, textWords } from './input.js'

export const LIMITS = ['maxTextureDimension1D', 'maxTextureDimension2D', 'maxTextureDimension3D', 'maxTextureArrayLayers',
  'maxBufferSize', 'maxUniformBufferBindingSize', 'maxStorageBufferBindingSize', 'maxComputeWorkgroupStorageSize',
  'maxComputeInvocationsPerWorkgroup', 'maxComputeWorkgroupSizeX', 'maxComputeWorkgroupSizeY', 'maxComputeWorkgroupSizeZ',
  'maxComputeWorkgroupsPerDimension']

export function adapterRecord(adapter, device) {
  const info = adapter.info ?? {}, features = [...device.features]
  return [
    ...textWords(info.description || info.device || ''), ...textWords(info.vendor || ''), ...textWords(''), ...textWords(''),
    LIMITS.length, ...LIMITS.flatMap(name => real(device.limits[name])),
    features.length, ...features.flatMap(textWords),
    // A browser hides the PCI id and the graphics memory.
    0, info.subgroupMinSize || 0, 0,
  ]
}
