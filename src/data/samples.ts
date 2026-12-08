import type { Process } from '../model/types'

/** The 3 sample processes from the prototype. All are clean (health 100)
 *  by design, so any flag you see after editing is caused by your edit. */
export const SAMPLE_PROCESSES: Process[] = [
  {
    id: 'client-onboarding',
    name: 'Client Onboarding',
    description: 'From first enquiry to a checked-in, paying client.',
    steps: [
      { id: 'co-1', title: 'Discovery call', owner: 'Sales', system: 'Phone', type: 'task', durationMinutes: 60, inputs: ['client enquiry'], outputs: ['discovery notes'] },
      { id: 'co-2', title: 'Send proposal', owner: 'Sales', system: 'Email', type: 'communication', durationMinutes: 45, inputs: ['discovery notes'], outputs: ['proposal'] },
      { id: 'co-3', title: 'Agreement signed', owner: 'Sales', system: 'DocuSign', type: 'approval', durationMinutes: 30, inputs: ['proposal'], outputs: ['signed agreement'] },
      { id: 'co-4', title: 'Collect payment', owner: 'Finance', system: 'Stripe', type: 'payment', durationMinutes: 15, inputs: ['signed agreement'], outputs: ['payment receipt'] },
      { id: 'co-5', title: 'Provision account', owner: 'Ops', system: 'Internal tool', type: 'automated', durationMinutes: 30, inputs: ['payment receipt'], outputs: ['live account'] },
      { id: 'co-6', title: 'Send welcome email', owner: 'Ops', system: 'Email', type: 'communication', durationMinutes: 15, inputs: ['live account'], outputs: ['welcome sent'] },
      { id: 'co-7', title: 'Check-in call', owner: 'Ops', system: 'Phone', type: 'task', durationMinutes: 30, inputs: ['welcome sent'], outputs: ['check-in notes'] },
    ],
  },
  {
    id: 'order-fulfillment',
    name: 'Order Fulfillment',
    description: 'From order received to delivery confirmed.',
    steps: [
      { id: 'of-1', title: 'Order received', owner: 'Ops', system: 'Shopify', type: 'automated', durationMinutes: 10, inputs: ['customer order'], outputs: ['order confirmed'] },
      { id: 'of-2', title: 'Pick items', owner: 'Warehouse', system: 'Manual', type: 'task', durationMinutes: 60, inputs: ['order confirmed'], outputs: ['items picked'] },
      { id: 'of-3', title: 'Pack order', owner: 'Warehouse', system: 'Manual', type: 'task', durationMinutes: 30, inputs: ['items picked'], outputs: ['packed order'] },
      { id: 'of-4', title: 'Ship order', owner: 'Warehouse', system: 'Courier', type: 'task', durationMinutes: 20, inputs: ['packed order'], outputs: ['tracking number'] },
      { id: 'of-5', title: 'Send tracking email', owner: 'Ops', system: 'Email', type: 'communication', durationMinutes: 10, inputs: ['tracking number'], outputs: ['tracking sent'] },
      { id: 'of-6', title: 'Confirm delivery', owner: 'Ops', system: 'Courier', type: 'task', durationMinutes: 15, inputs: ['tracking sent'], outputs: ['delivery confirmed'] },
    ],
  },
  {
    id: 'content-approval',
    name: 'Content Approval',
    description: 'From brief to published, shared content.',
    steps: [
      { id: 'ca-1', title: 'Draft content', owner: 'Content', system: 'Docs', type: 'task', durationMinutes: 120, inputs: ['brief'], outputs: ['draft'] },
      { id: 'ca-2', title: 'Review draft', owner: 'Editor', system: 'Docs', type: 'task', durationMinutes: 45, inputs: ['draft'], outputs: ['review notes'] },
      { id: 'ca-3', title: 'Revise content', owner: 'Content', system: 'Docs', type: 'task', durationMinutes: 60, inputs: ['review notes'], outputs: ['revised draft'] },
      { id: 'ca-4', title: 'Approve for publish', owner: 'Editor', system: 'Docs', type: 'approval', durationMinutes: 15, inputs: ['revised draft'], outputs: ['approval'] },
      { id: 'ca-5', title: 'Publish content', owner: 'Content', system: 'CMS', type: 'task', durationMinutes: 15, inputs: ['approval'], outputs: ['published post'] },
      { id: 'ca-6', title: 'Share on social', owner: 'Content', system: 'Social', type: 'communication', durationMinutes: 15, inputs: ['published post'], outputs: ['social post live'] },
    ],
  },
]
