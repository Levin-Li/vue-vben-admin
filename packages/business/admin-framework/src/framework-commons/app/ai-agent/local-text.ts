/** 可选的浏览器本地能力：不安装依赖、不拉取脚本或语言数据。 */
export async function localText(image: HTMLCanvasElement): Promise<string[]> {
  type Detector = { detect:(image:HTMLCanvasElement)=>Promise<Array<{rawValue?:string}>> };
  const Native = (globalThis as unknown as {TextDetector?:new()=>Detector}).TextDetector;
  if (!Native) throw new Error('此浏览器不支持本地文字识别，可继续读取 DOM 或经批准分享图像');
  const results = await new Native().detect(image);
  return results.slice(0,60).map(v=>v.rawValue?.trim()||'').filter(Boolean).map(v=>v.slice(0,180));
}
