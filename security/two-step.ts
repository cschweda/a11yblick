import config from "../a11yblick.config.ts";

// The rule on two-step sign-in, in the words that may be quoted: on the app's
// Security page and on the public site. Decided by the owner (December 29 and
// 31, 2026): required of everybody, without exception (design §10.2).
export const TWO_STEP_RULE = {
  title: "Two-step sign-in: no exceptions",
  lead: "Nobody can sign in to use a11yblick without two-step sign-in. There are no exceptions.",
  points: [
    "The rule applies to every account at every level: Auditor, Editor, Admin and Superadmin. It applies in the same way to auditors, lawyers, managers and developers, the developer of a11yblick included. No setting turns it off.",
    "After the password, each sign-in needs a code from an authenticator app, or one of the backup codes issued with it. A person who has no authenticator app, or does not wish to use one, cannot use a11yblick.",
    `Until the app has been connected and its first code checked, a new account opens one page only: the one on which the app is connected. After ${config.accounts.twoStep.setupHours} hours without that, the password alone no longer signs in.`,
    "If a phone is lost, a backup code can be used in place of the app’s code. A superadmin can also disconnect the lost phone. Nothing then opens for that person until another has been connected.",
  ],
  limit: "The pages that an installation chooses to make public, and a report that is shared by a link, can be read without an account. Nothing in a11yblick can be changed from them.",
};
