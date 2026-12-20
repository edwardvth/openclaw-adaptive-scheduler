# Draft only: Can plugins observe Auto device placement without changing dispatch?

Auto can select an eligible device with free slots even when a workload would leave little memory headroom. A synthetic example: a 1 GiB job on a device with 2,500 MiB available and a 2 GiB reserve. Slots alone cannot express that policy. This is a feature request, not a confirmed crash report.

Is there a supported way for an opt-in diagnostics consumer to compare eligible Auto candidates, net slots, initial selection and final outcome after retries? If not, would a bounded read-only event for that purpose be welcome? Keep resource policy outside core. No task content, new dispatch authority, synchronous callbacks or changes to default placement.

Alternatives: external monitoring lacks candidate and retry context; reducing concurrency globally also penalizes healthy devices. A plugin using existing diagnostics would be preferable to new core API surface.

Prior work: #136882 and #136893 closed for inactivity; #84758 closed unmerged. A standalone synthetic lab tests eligibility, memory accounting and recovery. Before filing: check current release, include a redacted reproduction and verified SDK gap, and link only publicly accessible evidence.

Follow-up, not part of the observer patch: owner-selected Always-on or Personal devices with configurable uninterrupted idle (15 minutes by default), host-side pause acknowledgement and same-device recovery. The [standalone prototype](https://github.com/edwardvth/openclaw-adaptive-work-balancer) simulates both policies. It does not demonstrate live suspension. Would maintainers prefer an official extension for policy with only observation and capability contracts in core?
