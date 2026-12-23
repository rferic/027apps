package com.rferic.zero27apps.ui.screens

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.TodoBoardDto
import com.rferic.zero27apps.data.TodoGroupDto
import com.rferic.zero27apps.data.TodoPowerRow
import com.rferic.zero27apps.data.TodoSeasonDto
import com.rferic.zero27apps.ui.components.BottomActionDock
import com.rferic.zero27apps.ui.components.primaryDockAction
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.theme.LocalPalette

/**
 * The season in progress and the archive (spec §10), read as a results screen:
 * a podium that grows on entry, the big points count, and the rest of the
 * ranking below. Closing is the owner's call and only makes sense in `infinite`
 * mode: a weekly, monthly or yearly season closes itself.
 */
@Composable
fun TodoPowerPane(
    group: TodoGroupDto?,
    board: TodoBoardDto?,
    seasons: List<TodoSeasonDto>,
    isOwner: Boolean,
    userId: String?,
    onCloseSeason: () -> Unit,
    onOpenSeason: (Int) -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val rows = board?.rows ?: emptyList()
    val closed = seasons.filter { it.closedOn != null }

    Column(Modifier.fillMaxSize()) {
    Column(
        Modifier
            .weight(1f)
            .fillMaxWidth()
            .padding(horizontal = 20.dp)
            .padding(bottom = 12.dp)
            .verticalScroll(rememberScrollState()),
    ) {
        ResultsHead(
            season = board?.seasonNumber ?: 1,
            period = board?.period ?: group?.powerPeriod,
            closedOn = null,
            winner = null,
        )
        Spacer(Modifier.height(16.dp))
        if (rows.isEmpty()) {
            Text(strings.todoEmpty, color = palette.mutedForeground, fontSize = 13.sp)
        } else {
            Podium(rows, userId)
            Ranking(rows, userId)
        }

        Spacer(Modifier.height(20.dp))
        if (isOwner && group?.powerPeriod == "infinite") {
            Text(
                strings.todoCloseSeasonHint,
                color = palette.mutedForeground,
                fontSize = 11.sp,
                modifier = Modifier.padding(top = 6.dp),
            )
        }

        if (closed.isNotEmpty()) {
            TodoSectionLabel(strings.todoArchive)
            closed.forEach { season ->
                Row(
                    Modifier
                        .fillMaxWidth()
                        .background(palette.surface, RoundedCornerShape(16.dp))
                        .border(1.dp, palette.border, RoundedCornerShape(16.dp))
                        .clickable { onOpenSeason(season.number) }
                        .padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        "${strings.todoSeason} ${season.number}",
                        color = palette.foreground,
                        fontSize = 13.sp,
                        modifier = Modifier.weight(1f),
                    )
                    Text(
                        strings.todoClosedOn.replace("{date}", season.closedOn ?: ""),
                        color = palette.mutedForeground,
                        fontSize = 11.sp,
                    )
                }
                Spacer(Modifier.height(8.dp))
            }
        }
    }
    if (isOwner && group?.powerPeriod == "infinite") {
        BottomActionDock(
            navigationBarsPadding = false,
            actions = listOf(
                primaryDockAction(
                    label = strings.todoCloseSeason,
                    onClick = onCloseSeason,
                ),
            ),
        )
    }
    }
}

/** One archived season: the same results screen, with its winner on top. */
@Composable
fun TodoSeasonPane(season: TodoSeasonDto?, userId: String?) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val rows = season?.rows ?: emptyList()

    Column(
        Modifier
            .fillMaxSize()
            .padding(horizontal = 20.dp)
            .padding(bottom = 24.dp)
            .verticalScroll(rememberScrollState()),
    ) {
        if (season == null) {
            Text(strings.todoEmpty, color = palette.mutedForeground, fontSize = 13.sp)
            return@Column
        }
        ResultsHead(
            season = season.number,
            period = season.period,
            closedOn = season.closedOn,
            winner = rows.firstOrNull()?.displayName,
        )
        Spacer(Modifier.height(16.dp))
        if (rows.isEmpty()) {
            Text(strings.todoEmpty, color = palette.mutedForeground, fontSize = 13.sp)
        } else {
            Podium(rows, userId)
            Ranking(rows, userId)
        }
    }
}

/** Season, period, totals and, when it is over, who won and when it closed. */
@Composable
private fun ResultsHead(
    season: Int,
    period: String?,
    closedOn: String?,
    winner: String?,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    Column(Modifier.fillMaxWidth()) {
        Text("⚡", fontSize = 28.sp)
        Text(
            "${strings.todoSeason} $season",
            color = palette.foreground,
            fontSize = 26.sp,
            fontWeight = FontWeight.Black,
        )
        powerPeriodName(period, strings)?.let { name ->
            Text(name, color = palette.mutedForeground, fontSize = 12.sp)
        }
        winner?.let {
            Text(
                strings.todoWinner.replace("{name}", it),
                color = palette.accent,
                fontSize = 14.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.padding(top = 6.dp),
            )
        }
        closedOn?.let {
            Text(
                strings.todoClosedOn.replace("{date}", it),
                color = palette.mutedForeground,
                fontSize = 11.sp,
            )
        }
    }
}

/**
 * The top three as a podium: the winner in the middle and taller, its bar in
 * the module's colour. The bars grow once when the screen opens — the only
 * flourish, and the one that makes it read as a results screen.
 */
@Composable
private fun Podium(rows: List<TodoPowerRow>, userId: String?) {
    val top = rows.take(3)
    if (top.isEmpty()) return
    val palette = LocalPalette.current
    val strings = LocalStrings.current

    val places = when (top.size) {
        1 -> listOf(top[0])
        2 -> listOf(top[1], top[0])
        else -> listOf(top[1], top[0], top[2])
    }
    var grown by remember(top.map { it.position }) { mutableStateOf(false) }
    LaunchedEffect(Unit) { grown = true }

    Row(
        Modifier.fillMaxWidth().padding(top = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.Bottom,
    ) {
        places.forEach { row ->
            val place = row.position.coerceIn(1, 3)
            val mine = userId != null && row.userId == userId
            val target = when (place) {
                1 -> 128.dp
                2 -> 100.dp
                else -> 80.dp
            }
            val bar by animateDpAsState(
                targetValue = if (grown) target else 0.dp,
                animationSpec = tween(durationMillis = 650, delayMillis = (3 - place) * 90),
                label = "podium",
            )
            Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(medal(place), fontSize = 22.sp)
                Spacer(Modifier.height(4.dp))
                Box(
                    Modifier
                        .size(38.dp)
                        .background(
                            if (place == 1) palette.accent else palette.muted,
                            CircleShape,
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        com.rferic.zero27apps.ui.components.avatarInitials(row.displayName),
                        color = if (place == 1) palette.accentForeground else palette.foreground,
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold,
                    )
                }
                Spacer(Modifier.height(4.dp))
                Text(
                    row.displayName,
                    color = if (mine) palette.accent else palette.foreground,
                    fontSize = 12.sp,
                    fontWeight = if (mine) FontWeight.Bold else FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    textAlign = TextAlign.Center,
                )
                Spacer(Modifier.height(4.dp))
                // The score sits above its bar, so the growing bar never clips it.
                Text(
                    "${row.points} ⚡",
                    color = if (mine) palette.accent else palette.foreground,
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Black,
                )
                Spacer(Modifier.height(6.dp))
                Box(
                    Modifier
                        .fillMaxWidth()
                        .height(bar)
                        .background(
                            if (place == 1) palette.accent else palette.muted,
                            RoundedCornerShape(topStart = 10.dp, topEnd = 10.dp),
                        ),
                )
            }
        }
    }
    Text(
        totals(rows, strings),
        color = palette.mutedForeground,
        fontSize = 11.sp,
        modifier = Modifier.fillMaxWidth().padding(top = 10.dp),
        textAlign = TextAlign.Center,
    )
}

/** From the fourth on: one compact line each, the caller in the accent. */
@Composable
private fun Ranking(rows: List<TodoPowerRow>, userId: String?) {
    val rest = rows.drop(3)
    if (rest.isEmpty()) return
    val palette = LocalPalette.current
    val strings = LocalStrings.current

    Column(Modifier.fillMaxWidth().padding(top = 12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        rest.forEach { row ->
            val mine = userId != null && row.userId == userId
            val accent = if (mine) palette.accent else palette.foreground
            Row(
                Modifier
                    .fillMaxWidth()
                    .background(palette.surface, RoundedCornerShape(12.dp))
                    .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    "${row.position}",
                    color = palette.mutedForeground,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.width(22.dp),
                )
                Column(Modifier.weight(1f)) {
                    Text(
                        row.displayName,
                        color = accent,
                        fontSize = 13.sp,
                        fontWeight = if (mine) FontWeight.Bold else FontWeight.Medium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        "${row.tasksDone} " +
                            (if (row.tasksDone == 1) strings.todoTasksDoneOne else strings.todoTasksDone),
                        color = palette.mutedForeground,
                        fontSize = 10.sp,
                    )
                }
                Text(
                    "${row.points} ⚡",
                    color = if (mine) palette.accent else palette.foreground,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold,
                )
            }
        }
    }
}

/** The whole board totals, under the podium. */
private fun totals(rows: List<TodoPowerRow>, strings: Strings): String {
    val points = rows.sumOf { it.points }
    val done = rows.sumOf { it.tasksDone }
    return "$points ⚡ · $done " + (if (done == 1) strings.todoTasksDoneOne else strings.todoTasksDone)
}

private fun medal(place: Int): String = when (place) {
    1 -> "🥇"
    2 -> "🥈"
    else -> "🥉"
}
