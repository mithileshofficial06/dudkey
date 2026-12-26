# What a check of a token sees

Most tools that call a Stellar token locked look at its issuer. Some look at the admin of the
token's contract too. This compares the two with Dudkey on nine made-up tokens, for which we know the
truth. [The test](../test/compare.test.ts) makes them, asks all three, and writes this table. It runs
on every push.

<!-- table -->

| Is it true that no more can be made?                                               | Truth | Issuer         | Issuer and admin | Dudkey      |
| ---------------------------------------------------------------------------------- | ----- | -------------- | ---------------- | ----------- |
| Locked, and nothing is left                                                        | yes   | yes            | yes              | yes         |
| Not locked, because its issuer wants to make more later                            | no    | no             | no               | no          |
| The master key is off, and a second key still counts                               | no    | no             | no               | no          |
| Locked, but the contract of the token obeys somebody else                          | no    | **yes**, wrong | no               | no          |
| Locked, but an old offer of the issuer still sells                                 | no    | **yes**, wrong | **yes**, wrong   | no          |
| Locked, but an allowance from last week still works                                | no    | **yes**, wrong | **yes**, wrong   | no          |
| Locked, but an allowance still works that is older than what the network remembers | no    | **yes**, wrong | **yes**, wrong   | cannot tell |
| An old token with a contract, and nobody has an allowance                          | yes   | yes            | yes              | cannot tell |
| The issuer was deleted, and its old key can open it again                          | no    | cannot tell    | cannot tell      | no          |
| **Says yes, and it is false**                                                      |       | 4              | 3                | 0           |
| **Says no, and it is true**                                                        |       | 0              | 0                | 0           |
| **Cannot tell**                                                                    |       | 1              | 1                | 2           |

<!-- /table -->

How to read it:

- The first two columns are the best version of such a check that we could think of: they use
  Dudkey's own eyes, but look only where the name says. They stand for no product. We have not run
  the tools of others on these tokens, so there are no numbers about them here.
- "Cannot tell" costs somebody time, and we count it. Dudkey says it where the network has forgotten
  too much: allowances from before about a week ago are on no list. The count of the whole ledger
  behind [the page](https://mithileshofficial06.github.io/dudkey/token/) closes that gap on mainnet up to
  its own date.
- We made the tokens up ourselves. So the table shows what we have thought of, and not what we have
  missed. That is why there is money on it: whoever finds a tenth case can take a pot.

## The same on mainnet

The count of 25 December 2026 found 120,047 locked tokens that somebody holds. More can still be made
of 48 of them. A check of the issuer would call all 48 locked. One that also looks at the admin would
find 16 of them, and miss the 32 with an open offer. No allowance was left on that day.

That is 0.04 % of the locked tokens, and 6 of the 2,953 with a hundred holders or more, which is
0.2 %. An open way is not a theft: some offers are the original sale, and some admins are contracts
that were meant to make more. But a buyer cannot see it.

## What only a pot can say

Checks can say that they found nothing. They cannot say how sure they are in a way that costs them
something. A pot adds two more questions, and Dudkey answers no if one of them fails:

| On the ledger                                           | What Dudkey decides              |
| ------------------------------------------------------- | -------------------------------- |
| The promise of the pot allows for more than there are   | no, and says how many more       |
| The money may leave before the time that somebody needs | no, and says when it leaves      |
| The money is less than what new ones would sell for     | no, and says how much is missing |
| Somebody has won it with a proof                        | no, and says when                |
| Nobody can read the pots                                | no answer, which is not a yes    |
