### Governance

#### Registration steps
1) Contract owner makes and deploys the contract, naming the Regulator's address.
2) The Regulator publishes the public key of their nullifier key for the contract, in one transaction (`publish_regulator_keys`). The key depends on the contract's address, so it cannot be given at deployment. Nothing else works until the Regulator publishes it. The Regulator's address and key are public.
3) Participants register off-chain, receive the authority's info and store it in the PXE.
4) The participant submits `request_registration`. This proves their registration id, which only their own wallet can do, and emits a request nullifier, hash(participant address, registration id).
    - The registration id is the x coordinate of nsk_app * G, the public key of the participant's nullifier key for the contract.
    - The participant sends the Regulator their address and registration id off-chain.
5) On approval, the Regulator submits `register` with the participant's address and registration id. This will:
    - Fail unless the request nullifier exists, so the Regulator can register nobody under an id that is not theirs.
    - Store a Registration Nullifier ("I am registered"), hash(participant address, registration id). See Transfer below for why the address is in it.
    - Give the participant their first freeze note.
    - Create a registration note for the Regulator, which records the participant's address and registration id. Only the Regulator can decrypt it.

Registration takes two transactions because each proves something only its sender can. Only the participant's wallet can prove the registration id, and only the Regulator can approve. A wrong registration id would let a note be spent twice, once by its owner and once by the Regulator.

#### Transfer
Both the token contract and the CCB token contract implement a transfer function broadly as follows. Checks within the body of the transfer function include:
1) The sender is registered.
2) The recipient is registered.
    - The sender must already know the recipient's details and have saved them in their wallet. The app can do this with the contract's `remember_registration_id`.
    - The recipient's details are their address and their registration id.
    - The transfer and the mint take the same arguments as the upstream token. The contract loads the recipient's registration id from the wallet that runs the call, and fails when the wallet has none. It then recomputes the recipient's Registration Nullifier as hash(recipient address, registration id) and proves it exists.
    - The Regulator's wallet needs no such step. `register` creates a note for the Regulator that records the participant's address and registration id, and the Regulator's calls read the id from it.
    - A wallet restored from its keys gets the Regulator's notes back when it syncs. Ids saved with `remember_registration_id` are local to the wallet, so a restored sender asks the recipient again.
    - The wallet does not supply the Registration Nullifier itself. A nullifier on its own names no address, so any Registrant's nullifier would pass for any recipient.
    - The registration id is the public key of the recipient's nullifier key for the contract (see Registration steps). Outsiders do not know it, so it keeps anyone who knows only the address from checking whether it is registered.
    - The contract writes the recipient's registration id into the note it creates for them. The Regulator derives the note's nullifier from it.
3) They are not frozen.
    - A freeze note ("I am not frozen") tracks a user's unfrozen status. The notes are in a private set, not a PrivateMutable, because the Regulator must be able to nullify the note, and a PrivateMutable cannot be left with no note and then be given a new one. The note's nullifier uses no key, and the contract sends each note to the Regulator, so the Regulator can nullify it. To freeze the user, the Regulator nullifies the latest such note without creating a replacement. The user can then make no further transfers, because a spend takes one note from the set, nullifies it and creates a replacement. See the Freeze sections of REGULATOR.md for details, unfreezing, and a race-free alternative.

#### Building the note
1) Encrypt the outgoing note preimage to the recipient and the authority (in separate private logs).
2) The nullifier is hash(note hash, shared secret). The shared secret is the x coordinate of nsk_app * authority_Npk, which equals authority_nsk_app * (nsk_app * G).
    - The owner derives it from their own key and the authority's public key.
    - The authority derives it from their own key and the registration id in the note.
    - Nobody else can derive it, so the sender of a note cannot tell when the recipient spends it.
3) A wallet computes a note's nullifier when it receives the note, and must pick the derivation for the account it is syncing for. Each contract sets a sync handler that records that account (`sync_remembering_account`).
