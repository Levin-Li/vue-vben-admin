import { z } from 'zod/v4';
import { AgentPlanError } from './skills';

// OpenAI 工具可以携带简版参数说明，但请求必须通过完整本地契约。
export function validateJsonInput(schema: Record<string, unknown>) {
  const validator = z.fromJSONSchema(schema);
  return (input: Record<string, unknown>) => {
    const result = validator.safeParse(input);
    if (!result.success) {
      const issues = result.error.issues
        .slice(0, 4)
        .map((i) => i.path.join('.') + ' ' + i.message);
      throw new AgentPlanError(
        '请按接口契约修正参数：' + issues.join('，').slice(0, 270),
      );
    }
  };
}
