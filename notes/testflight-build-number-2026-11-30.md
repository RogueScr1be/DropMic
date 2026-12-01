# TestFlight build-number repair

The release candidate at `cffddfb` built successfully but App Store Connect rejected its automatic submission: version 1.0.0 build 7 had already been used. The next source commit pins local version management and advances the source seed from 6 to 7; production auto-increment should generate build 8.

Risk and blast radius: iOS release build numbering only. No database, auth, purchase, storage, provider, or public-release behavior changes. Another build from the same source commit can repeat 8. Rollback restores the prior EAS configuration but would reintroduce the duplicate; prefer advancing the seed for the next build. Verify the EAS artifact and Apple submission separately.
