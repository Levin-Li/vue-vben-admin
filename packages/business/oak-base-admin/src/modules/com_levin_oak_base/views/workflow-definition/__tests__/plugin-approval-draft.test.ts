import { expect, it } from 'vitest';

import {
  projectDraftV3ToV2,
  projectV3ToV2,
} from '../../../../../../../bpm-designer/src/workflow-tree-version';
import { pluginApprovalDraft } from '../plugin-approval-draft';

it('插件审批草稿复用第三版授权绑定和真实投影器，须显式指定独立审批人', () => {
  const draft = pluginApprovalDraft();
  const original = projectDraftV3ToV2(draft);
  expect(original.businessBinding).toMatchObject({
    businessType: 'workflow-request',
    contractVersion: '1',
    applicantField: 'ownerId',
  });
  expect(original.purposeKey).toBe('plugin-approval');
  expect(original.nodes[1]).toMatchObject({
    type: 'userTask',
    allowSelfApproval: false,
    candidateUsers: [],
  });
  draft.flowTree.next!.candidateUsers = ['user:reviewer'];
  const graph = projectV3ToV2(draft);
  expect(graph.outcomeActions).toEqual({
    Approved: [{ action: 'request.approve', parameters: {} }],
    Rejected: [{ action: 'request.reject', parameters: {} }],
  });
  expect(pluginApprovalDraft().flowTree.next?.candidateUsers).toEqual([]);
});
