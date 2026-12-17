module TsukuruPlay
  PID = Win32API.new("kernel32","GetCurrentProcessId","","L").call
  def self.log(msg)
    File.open("Tsukuru-"+RUN_ID+".log","ab") {|f| f.write(msg.to_s+"\n")}
  end
  def self.failure(reason)
    log("ERROR "+reason)
    exit
  end
  STEPS = [[2,0,1],[4,-1,0],[6,1,0],[8,0,-1]]
  def self.next_step(pl,event)
    queue=[[pl.x,pl.y,nil]]
    visited={[pl.x,pl.y]=>true}
    until queue.empty? || visited.size>16000
      x,y,first=queue.shift
      return first if (x-event.x).abs+(y-event.y).abs==1
      STEPS.each do |d,dx,dy|
        nx=x+dx
        ny=y+dy
        next if visited[[nx,ny]] || (nx==event.x && ny==event.y)
        next unless $game_map.valid?(nx,ny) && pl.passable?(x,y,d)
        visited[[nx,ny]]=true
        queue << [nx,ny,first || d]
      end
    end
    failure("no walkable approach")
  end
  def self.check
    pl=$game_player
    id=$game_map.map_id
    log("MAP "+[id,pl.x,pl.y,Graphics.frame_count].join(",")) unless @started
    @started=true
    return :walking if pl.moving?
    return if EVENT_ID==0
    event=$game_map.events[EVENT_ID]
    failure("missing event") unless event
    dx=event.x-pl.x
    dy=event.y-pl.y
    if dx.abs+dy.abs!=1
      @steps=(@steps || 0)+1
      failure("walk limit") if @steps>48
      d=next_step(pl,event)
      before=[pl.x,pl.y]
      if XP
        pl.send({2=>:move_down,4=>:move_left,6=>:move_right,8=>:move_up}[d])
      else
        pl.move_straight(d)
      end
      failure("walk blocked") if before==[pl.x,pl.y]
      log("WALK "+[pl.x,pl.y,d].join(","))
      return :walking
    end
    dir=dx==1 ? 6 : dx==-1 ? 4 : dy==1 ? 2 : 8
    if XP
      pl.send({2=>:turn_down,4=>:turn_left,6=>:turn_right,8=>:turn_up}[dir])
    else
      pl.set_direction(dir)
    end
    pl.check_event_trigger_there([0])
    failure("event did not start") unless event.instance_variable_get(:@starting)
    log("TRIGGER "+[EVENT_ID,event.x,event.y,dir].join(","))
  end
  def self.sample
    return unless EVENT_ID>0
    t=XP ? $game_temp.message_text : $game_message.instance_variable_get(:@texts).join("\n")
    @dialogue=t.dup if t && !t.empty?
  end
  def self.receipt
    if EVENT_ID!=0
      text=@dialogue
      failure("no dialogue") if text.nil? || text.empty?
      log("DIALOGUE "+text.strip.unpack("H*")[0])
    end
    log("READY "+RUN_ID+" "+PID.to_s)
  end
end
module Audio
  def self.bgm_play(*args); end
  def self.me_play(*args); end
  def self.bgs_play(*args); end
  def self.se_play(*args); end
end
module TsukuruPlay
  mode=XP ? $DEBUG : $TEST
  log("BOOT "+[PID,RUBY_VERSION,mode,RUN_ID].join(","))
  failure("editor test mode missing") unless mode
end
class Scene_Title
  alias tsukuru_title_update update
  def update
    tsukuru_title_update
    @tsu_frames=(@tsu_frames || 0)+1
    if @tsu_frames==5
      TsukuruPlay.log("TITLE new_game")
      command_new_game
    end
  end
end
if TsukuruPlay::XP
  class Interpreter
    alias tsukuru_before_message command_101
    def command_101
      TsukuruPlay.log("COMMAND 101")
      ok=tsukuru_before_message
      TsukuruPlay.sample
      ok
    end
  end
end
class Scene_Map
  alias tsukuru_map_update update
  def update
    tsukuru_map_update
    @tsu_frames=(@tsu_frames || 0)+1
    if @tsu_frames>=14 && !@tsu_arrived
      @tsu_arrived=@tsu_frames unless TsukuruPlay.check==:walking
    end
    if @tsu_arrived
      age=@tsu_frames-@tsu_arrived
      TsukuruPlay.sample if age<51
      TsukuruPlay.receipt if age==51
    end
  end
end
