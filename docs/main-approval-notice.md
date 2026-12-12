# Main approval waits for Patrick

This file is on the branch of a draft pull request that never merges and
never closes. Every promotion to main that waits for Patrick's approval in
the Main environment, and how each wait ended, is a comment on that pull
request, written by promote-main.yml (scripts/release/Promote-Waits.ps1).
The Claude session that keeps Patrick's report page is woken by those
comments and puts each wait on the page. The same comments go on the issue
labelled "notice: main approval", which is the record.

If the pull request is closed, the next wait reopens it. If it is gone, the
next wait opens it again from this branch, so this branch stays.
